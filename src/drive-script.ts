export function driveScript(origin:string, code:string) {
  return `// Gunakan satu proyek pribadi untuk satu keluarga.
function pasangCadangan() {
  const props = PropertiesService.getUserProperties();
  const code = ${JSON.stringify(code)};
  if (props.getProperty("setup") !== code) {
    const pair = JSON.parse(kirimKeSilsilah(code, {action:"pair"}).getContentText());
    if (!pair.token) throw Error("Buat kode baru di Yaabaniina.");
    const folder = DriveApp.createFolder("Yaabaniina - " + pair.space);
    props.setProperties({setup:code, token:pair.token, folder:folder.getId(), revision:"0"});
  }
  const triggers = ScriptApp.getProjectTriggers().filter(t => ["cadangkanKeluarga","cadanganDanLaporan"].includes(t.getHandlerFunction()));
  if (!triggers.length) {
    ScriptApp.newTrigger("cadangkanKeluarga").timeBased().atHour(2).everyDays(1).inTimezone("Asia/Jakarta").create();
  }
  cadangkanKeluarga();
}

function kirimKeSilsilah(token, payload) {
  const response = UrlFetchApp.fetch(${JSON.stringify(origin+"/api/drive-transfer")}, {
    method:"post", contentType:"application/json", payload:JSON.stringify(payload),
    headers:{"X-Silsilah-Backup":token}, followRedirects:false, muteHttpExceptions:true
  });
  if (response.getResponseCode() === 403) {
    if (payload.action !== "pair") hentikanCadangan();
    throw Error("Koneksi berakhir. Buat skrip baru dari Yaabaniina.");
  }
  if (response.getResponseCode() !== 200) throw Error("Server cadangan belum tersedia.");
  return response;
}

function cadangkanKeluarga() {
  const lock = LockService.getUserLock();
  if (!lock.tryLock(10000)) return;
  try {
    const props = PropertiesService.getUserProperties();
    const token = props.getProperty("token");
    if (!token) throw Error("Jalankan pasangCadangan terlebih dahulu.");
    const folder = DriveApp.getFolderById(props.getProperty("folder"));
    if (folder.isTrashed()) throw Error("Pulihkan folder cadangan dari sampah Google Drive.");
    const previous = Number(props.getProperty("revision"));
    const exists = folder.getFilesByName("Silsilah-r" + previous + ".zip").hasNext();
    const response = kirimKeSilsilah(token, {action:"download", revision:exists ? previous : 0});
    const headers = response.getHeaders();
    const header = name => headers[Object.keys(headers).find(k => k.toLowerCase() === name)];
    const revision = Number(header("x-family-revision"));
    if (!revision) {
      if (JSON.parse(response.getContentText()).unchanged) return;
      throw Error("Revisi tidak tersedia.");
    }
    const blob = response.getBlob();
    const checksum = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,blob.getBytes())
      .map(b => ("0" + (b & 255).toString(16)).slice(-2)).join("");
    if (checksum !== header("x-archive-sha256")) throw Error("Cadangan tidak lengkap.");
    const name = "Silsilah-r" + revision + ".zip";
    const files = folder.getFilesByName(name);
    let saved = false;
    while (files.hasNext()) {
      if (files.next().getDescription() === checksum) saved = true;
    }
    if (!saved) folder.createFile(blob.setName(name)).setDescription(checksum);
    kirimKeSilsilah(token,{action:"saved",revision:revision,folder:folder.getId()});
    props.setProperty("revision", String(revision));
  } finally { lock.releaseLock(); }
}

function hentikanCadangan() {
  ScriptApp.getProjectTriggers().filter(t => ["cadangkanKeluarga","cadanganDanLaporan"].includes(t.getHandlerFunction()))
    .forEach(t => ScriptApp.deleteTrigger(t));
  const props = PropertiesService.getUserProperties();
  ["setup","token","folder","revision"].forEach(k => props.deleteProperty(k));
}`;
}
