// What servers hand us, read with a limit: a body is given up on once it is larger than asked for
// (whatever its content-length said), and a picture is looked at before anything decodes it. An
// image file of a few kilobytes can unpack to gigabytes, and icons are decoded in this process.

/** the body, or null when it is larger than `max` bytes */
export const readCapped = async (res: Response, max: number): Promise<Buffer | null> => {
  if (Number(res.headers.get('content-length') ?? 0) > max || !res.body) {
    void res.body?.cancel().catch(() => undefined);
    return null;
  }
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(parts);
    size += value.length;
    if (size > max) {
      void reader.cancel().catch(() => undefined);
      return null;
    }
    parts.push(value);
  }
};

/** width and height as a png or jpeg says in its header (nativeImage reads only these two) */
export const imageSize = (b: Buffer): { width: number; height: number } | null => {
  if (b.length >= 24 && b.readUInt32BE(0) === 0x89504e47 && b.toString('latin1', 12, 16) === 'IHDR') return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  if (b.length < 4 || b.readUInt16BE(0) !== 0xffd8) return null;
  // jpeg: from marker to marker, up to the frame header (SOF0-15 without DHT, JPG and DAC)
  for (let i = 2; i + 9 < b.length; ) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1]!;
    if (m === 0xff) {
      i++;
      continue;
    }
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
    if (m === 0xd9 || m === 0xda) return null;
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
};
