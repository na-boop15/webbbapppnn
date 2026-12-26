// Read central directories and individual members from slices, including ZIP64.
async function openArchive(file) {
  const read = async (p, n) => {
    if (!Number.isSafeInteger(p) || p < 0 || p + n > file.size)
      throw Error("ZIP 파일이 불완전해요.");
    return new DataView(await file.slice(p, p + n).arrayBuffer());
  };
  const u = (b, p) => b.getUint32(p, true),
    h = (b, p) => b.getUint16(p, true),
    big = (b, p) => Number(b.getBigUint64(p, true));
  const end = Math.max(file.size - 65557, 0),
    tail = await read(end, file.size - end);
  let i = tail.byteLength - 22;
  for (; i >= 0; i--)
    if (
      u(tail, i) === 0x06054b50 &&
      i + 22 + h(tail, i + 20) === tail.byteLength
    )
      break;
  if (i < 0) throw Error("ZIP 형식을 확인해 주세요.");
  let count = h(tail, i + 10),
    len = u(tail, i + 12),
    start = u(tail, i + 16);
  if (count === 65535 || len === 0xffffffff || start === 0xffffffff) {
    const loc = await read(end + i - 20, 20),
      z = await read(big(loc, 8), 56);
    if (u(loc, 0) !== 0x07064b50 || u(z, 0) !== 0x06064b50)
      throw Error("ZIP64 헤더 오류");
    count = big(z, 32);
    len = big(z, 40);
    start = big(z, 48);
  }
  if (count > 100000 || len > 33554432) throw Error("ZIP 목록이 너무 커요.");
  const c = await read(start, len),
    entries = new Map(),
    utf = new TextDecoder(),
    kr = new TextDecoder("euc-kr");
  let encrypted = false;
  for (let p = 0, j = 0; j < count; j++) {
    if (u(c, p) !== 0x02014b50) throw Error("압축 목록을 확인해 주세요.");
    const n = h(c, p + 28),
      raw = new Uint8Array(c.buffer, p + 46, n);
    let name = utf.decode(raw);
    if (name.includes("�")) name = kr.decode(raw);
    name = name.replaceAll("\\", "/");
    let size = u(c, p + 24),
      compressed = u(c, p + 20),
      offset = u(c, p + 42);
    const end = p + 46 + n + h(c, p + 30);
    for (let a = p + 46 + n; a + 4 <= end; a += 4 + h(c, a + 2)) {
      if (h(c, a) !== 1) continue;
      let k = a + 4;
      if (size === 0xffffffff) {
        size = big(c, k);
        k += 8;
      }
      if (compressed === 0xffffffff) {
        compressed = big(c, k);
        k += 8;
      }
      if (offset === 0xffffffff) offset = big(c, k);
      break;
    }
    if (h(c, p + 8) & 1) encrypted = true;
    else if (!name.endsWith("/"))
      entries.set(name, { size, compressed, offset, method: h(c, p + 10) });
    p = end + h(c, p + 32);
  }
  if (!entries.size && encrypted)
    throw Error("암호가 걸린 ZIP은 지원하지 않아요.");
  return {
    names: [...entries.keys()],
    async member(name, volume = false) {
      const e = entries.get(name);
      if (!e) throw Error("파일을 찾지 못했어요.");
      const { size, compressed, offset, method } = e;
      const header = await read(offset, 30),
        p = offset + 30 + h(header, 26) + h(header, 28);
      if (u(header, 0) !== 0x04034b50 || p + compressed > file.size)
        throw Error("ZIP 항목 오류");
      const data = file.slice(p, p + compressed);
      if (!method && size === compressed && (volume || size <= 64000000))
        return data;
      if (method !== 8)
        throw Error("지원하지 않는 압축 방식 또는 파일 크기예요.");
      if (size > (volume ? 384 : 64) * 1024 * 1024)
        throw Error("한 권의 크기가 너무 커요. 권별 ZIP으로 추가해 주세요.");
      const reader = data
        .stream()
        .pipeThrough(new DecompressionStream("deflate-raw"))
        .getReader();
      let written = 0,
        parts = [];
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        written += value.length;
        if (written > size) {
          await reader.cancel();
          throw Error("압축 크기 오류");
        }
        parts.push(value);
      }
      if (written !== size) throw Error("압축 해제 실패");
      return new Blob(parts);
    },
  };
}
