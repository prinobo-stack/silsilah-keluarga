// Tambahkan sebagai Laporan.gs dalam proyek cadangan Yaabaniina yang sama.
function pasangLaporan() {
  const props = PropertiesService.getUserProperties();
  if (!props.getProperty("token") || !props.getProperty("folder"))
    throw Error("Gunakan proyek yang sudah menjalankan pasangCadangan.");
  cadanganDanLaporan();
  const triggers = ScriptApp.getProjectTriggers();
  if (!triggers.some(t => t.getHandlerFunction() === "cadanganDanLaporan")) {
    ScriptApp.newTrigger("cadanganDanLaporan").timeBased().atHour(2).everyDays(1).inTimezone("Asia/Jakarta").create();
  }
  triggers.filter(t => t.getHandlerFunction() === "cadangkanKeluarga")
    .forEach(t => ScriptApp.deleteTrigger(t));
}

function cadanganDanLaporan() {
  const props = PropertiesService.getUserProperties();
  try {
    cadangkanKeluarga();
  } finally {
    if (!props.getProperty("token")) {
      ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === "cadanganDanLaporan")
        .forEach(t => ScriptApp.deleteTrigger(t));
    }
  }
  const lock = LockService.getUserLock();
  lock.waitLock(15000);
  try {
    const revision = Number(props.getProperty("revision"));
    if (!revision) return;
    const folderId = props.getProperty("folder");
    const folder = DriveApp.getFolderById(folderId);
    const files = folder.getFilesByName("Silsilah-r" + revision + ".zip");
    let zip;
    while (files.hasNext()) {
      const file = files.next();
      const blob = file.getBlob();
      const hash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,blob.getBytes())
        .map(b => ("0" + (b & 255).toString(16)).slice(-2)).join("");
      if (file.getDescription() === hash) { zip = blob; break; }
    }
    if (!zip) throw Error("Cadangan belum lengkap. Coba lagi.");
    const entries = new Map(Utilities.unzip(zip.setContentType("application/zip")).map(b => [b.getName(),b]));
    const state = JSON.parse(entries.get("data.json").getDataAsString("UTF-8"));
    const key = "laporan-" + folderId;
    const id = props.getProperty(key);
    let book;
    if (id) {
      const file = DriveApp.getFileById(id);
      if (file.isTrashed()) throw Error("Pulihkan laporan dari Sampah Google Drive.");
      book = SpreadsheetApp.openById(id);
    } else {
      book = SpreadsheetApp.create("Silsilah · " + state.familyName);
      props.setProperty(key,book.getId());
      book.getSheets()[0].setName("Dashboard");
    }
    const reportFile = DriveApp.getFileById(book.getId());
    if (props.getProperty(key+"-ready") !== "yes") {
      reportFile.moveTo(folder);
      props.setProperty(key+"-ready","yes");
    }
    const photos = new Map();
    const media = new Map(state.media.map(m => [m.id,m]));
    const tables = tabelKeluarga_(state,revision);
    if (tables.Foto.length > 1) {
      const folders = folder.getFoldersByName("Foto anggota");
      const album = folders.hasNext() ? folders.next() : folder.createFolder("Foto anggota");
      for (const row of tables.Foto.slice(1)) {
        const photoId = row[2];
        if (!photos.has(photoId)) {
          const mime = media.get(photoId).mime;
          const blob = entries.get("media/"+photoId);
          const name = photoId+"."+mime.split("/")[1];
          const matches = album.getFilesByName(name);
          const photo = matches.hasNext() ? matches.next() : album.createFile(blob.setContentType(mime).setName(name));
          photos.set(photoId,photo.getUrl());
        }
        row[2] = photos.get(photoId);
      }
    }
    let index = 0;
    for (const [name,rows] of Object.entries(tables)) {
      const sheet = book.getSheetByName(name) || book.insertSheet(name);
      isiLaporan_(sheet,rows,index++);
    }
    SpreadsheetApp.flush();
    console.log(book.getUrl());
  } finally { lock.releaseLock(); }
}

function tabelKeluarga_(state,revision) {
  const people = new Map(state.persons.filter(p => !p.deletedAt).map(p => [p.id,p]));
  const parents = new Map();
  const tables = {
    Dashboard:[["Ringkasan keluarga","Keterangan"]],
    Anggota:[["Nama","Panggilan","Jenis kelamin","Tempat lahir","Tanggal lahir","Agama","No. HP","Alamat","Status","Tanggal wafat","ID anggota"]],
    "Orang Tua":[["Anak","Orang tua","Jenis hubungan","Peran","ID anak","ID orang tua"]],
    Pasangan:[["Nama","Pasangan","Status","Mulai","Selesai","ID pertama","ID kedua"]],
    Saudara:[["Kakak","Adik","Catatan","ID kakak","ID adik"]],
    Foto:[["Nama","ID anggota","Tautan foto"]],
    Riwayat:[["Nama","Dibuat","Terakhir diubah","Status profil","ID anggota"]]
  };
  const name = id => people.get(id).name;
  for (const p of state.parents) {
    if (!people.has(p.parentId) || !people.has(p.childId)) continue;
    if (!parents.has(p.childId)) parents.set(p.childId,[]);
    parents.get(p.childId).push(p.parentId);
    tables["Orang Tua"].push([name(p.childId),name(p.parentId),
      ({biological:"Kandung",step:"Tiri",adoptive:"Angkat"})[p.kind],p.role,p.childId,p.parentId]);
  }
  function address(id) {
    const queue = [id], seen = new Set();
    for (const current of queue) {
      if (seen.has(current)) continue;
      seen.add(current);
      const p = people.get(current);
      if (p.addressMode === "manual" || (!p.addressMode && p.address)) {
        if (current===id || (p.address || "").trim()) return p.address || "";
      } else queue.push(...(parents.get(current)||[]));
    }
    return "";
  }
  for (const p of people.values()) {
    tables.Anggota.push([p.name,p.nickname,({M:"Laki-laki",F:"Perempuan",U:"Belum diketahui"})[p.sex],
      p.place,p.birthApprox && p.birth ? "Sekitar "+p.birth : p.birth,p.religion,p.phone,address(p.id),
      ({living:"Hidup",deceased:"Wafat",unknown:"Belum diketahui"})[p.status],p.death,p.id]);
    if (p.photoId) tables.Foto.push([p.name,p.id,p.photoId]);
  }
  for (const u of state.unions) {
    const [a,b]=u.members;
    if (people.has(a) && people.has(b)) tables.Pasangan.push([name(a),name(b),
      ({married:"Menikah",divorced:"Bercerai",separated:"Berpisah",unknown:"Belum diketahui"})[u.status],u.start,u.end,a,b]);
  }
  for (const s of state.siblings || []) {
    if (people.has(s.olderId) && people.has(s.youngerId))
      tables.Saudara.push([name(s.olderId),name(s.youngerId),s.notes,s.olderId,s.youngerId]);
  }
  const date = value => value ? Utilities.formatDate(new Date(value),"Asia/Jakarta","dd/MM/yyyy HH:mm") : "";
  for (const p of [...state.persons].sort((a,b)=>Date.parse(b.deletedAt||b.updatedAt)-Date.parse(a.deletedAt||a.updatedAt))) {
    tables.Riwayat.push([p.name,date(p.createdAt),date(p.deletedAt||p.updatedAt),p.deletedAt?"Dihapus":"Aktif",p.id]);
  }
  tables.Dashboard.push(["Nama keluarga",state.familyName],["Revisi resmi",revision],["Diperbarui (WIB)",date(Date.now())],
    ["Anggota",people.size],["Laki-laki",tables.Anggota.filter(r=>r[2]==="Laki-laki").length],
    ["Perempuan",tables.Anggota.filter(r=>r[2]==="Perempuan").length],
    ["Sudah wafat",tables.Anggota.filter(r=>r[8]==="Wafat").length],
    ["Pasangan",tables.Pasangan.length-1],["Profil dengan foto",tables.Foto.length-1],
    ["Sumber","Data resmi Yaabaniina. Edit melalui aplikasi."]);
  return tables;
}

function isiLaporan_(sheet,rows,index) {
  const color = ["#12594c","#126b60","#345b86","#884668","#775728","#3a6575","#54487e"][index];
  const n = rows.length, width = rows[0].length;
  if (sheet.getMaxRows()<n) sheet.insertRowsAfter(sheet.getMaxRows(),n-sheet.getMaxRows());
  const filter = sheet.getFilter();
  if (filter) filter.remove();
  const previous = sheet.getLastRow();
  const range = sheet.getRange(1,1,n,width);
  const values = rows.map(row=>row.map(value=>{
    if (value == null) return "";
    if (typeof value === "number") return value;
    return /^[=+@-]/.test(value) ? "'"+value : value;
  }));
  range.setNumberFormat("@").setValues(values).setFontFamily("Arial").setFontSize(11)
    .setVerticalAlignment("middle").setWrap(true).setFontColor("#183b36")
    .setBackgrounds(rows.map((_,i)=>Array(width).fill(i%2?"#ffffff":"#edf5f2")));
  if (previous>n) sheet.getRange(n+1,1,previous-n,width).clearContent();
  sheet.setTabColor(color);
  sheet.setFrozenRows(1);
  sheet.setFrozenColumns(1);
  sheet.setHiddenGridlines(true);
  sheet.getRange(1,1,1,width).setBackground(color).setFontColor("#ffffff").setFontWeight("bold");
  sheet.setRowHeight(1,40);
  for (let i=0;i<width;i++) {
    const heading=rows[0][i];
    sheet.setColumnWidth(i+1,heading.startsWith("ID") || ["Alamat","Keterangan","Tautan foto"].includes(heading)?320:i<2?205:160);
  }
  if (n>1) {
    sheet.setRowHeights(2,n-1,32);
    if (index) range.createFilter();
    else sheet.getRange(2,1,n-1,1).setFontWeight("bold").setFontColor(color);
  }
}
