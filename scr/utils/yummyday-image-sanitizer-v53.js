'use strict';
// Restrict uploads to actual JPEG/PNG bitstreams and remove embedded metadata.
// SVG/HTML, thumbnails, GPS EXIF, text chunks and trailing bytes are not retained.
const MAX_BYTES = 3 * 1024 * 1024;
const MAX_DIMENSION = 4800;
const MAX_PIXELS = 18_000_000;
const PNG_MAGIC = Buffer.from([137,80,78,71,13,10,26,10]);
function validSize(w,h) {
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || w > MAX_DIMENSION || h > MAX_DIMENSION || w*h > MAX_PIXELS)
    throw new Error('Kích thước ảnh quá lớn hoặc không hợp lệ.');
}
function normalizeJpeg(data) {
  if (data.length < 24 || data[0]!==255 || data[1]!==216) throw new Error('File không phải ảnh JPEG hợp lệ.');
  let i = 2; const segments=[Buffer.from([255,216])]; let hasFrame=false,hasScan=false;
  while (i < data.length) {
    if (data[i] !== 255) throw new Error('Cấu trúc JPEG không hợp lệ.');
    const markerStart=i;
    while (data[i]===255) i++;
    const code = data[i++];
    if (!code || code===216 || code===217) throw new Error('Ảnh JPEG bị thiếu phần dữ liệu.');
    if (code === 218) { // SOS: preserve encoded pixel data, stop before trailing junk
      if (i+2>data.length) throw new Error('Ảnh JPEG bị hỏng.');
      const len=data.readUInt16BE(i);
      if (len<2 || i+len>data.length) throw new Error('Ảnh JPEG bị hỏng.');
      const eoi = data.lastIndexOf(Buffer.from([255,217]));
      if (eoi < i+len || eoi+2>data.length) throw new Error('Ảnh JPEG chưa hoàn chỉnh.');
      segments.push(data.subarray(markerStart,eoi+2)); hasScan=true; break;
    }
    if (code===1 || (code>=208 && code<=215)) {segments.push(data.subarray(markerStart,i));continue;}
    if (i+2>data.length) throw new Error('Ảnh JPEG bị hỏng.');
    const len=data.readUInt16BE(i);
    if (len<2 || i+len>data.length) throw new Error('Ảnh JPEG bị hỏng.');
    if ([192,193,194,195,198,199,201,202,203,205,206,207].includes(code)) {
      if (len<7) throw new Error('Thông số JPEG không hợp lệ.');
      validSize(data.readUInt16BE(i+3), data.readUInt16BE(i+5)); hasFrame=true;
    }
    // Strip APP0..APP15 and COM (including EXIF/GPS, XMP, ICC and embedded thumbnails).
    if (!((code>=224 && code<=239) || code===254)) segments.push(data.subarray(markerStart,i+len));
    i+=len;
  }
  if (!hasFrame || !hasScan) throw new Error('Ảnh JPEG không có dữ liệu ảnh.');
  return {extension:'jpg',mime:'image/jpeg',data:Buffer.concat(segments)};
}
// Recalculate no CRC: retained chunks are copied intact. Reject invalid chunk CRC.
const CRC_TABLE = Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=(c&1)?(0xEDB88320^(c>>>1)):(c>>>1);return c>>>0;});
function crc32(buffer,start,end){let c=0xffffffff;for(let i=start;i<end;i++) c=CRC_TABLE[(c^buffer[i])&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function normalizePng(data){
  if(data.length<45 || !data.subarray(0,8).equals(PNG_MAGIC))throw new Error('File không phải ảnh PNG hợp lệ.');
  const out=[PNG_MAGIC];let i=8,header=false,hasData=false,hasEnd=false;
  const keep=new Set(['IHDR','PLTE','IDAT','IEND','tRNS']);
  while(i<data.length){
    if(i+12>data.length)throw new Error('Ảnh PNG bị cắt ngắn.');
    const len=data.readUInt32BE(i), type=data.toString('ascii',i+4,i+8);
    if(len>MAX_BYTES || i+12+len>data.length || !/^[A-Za-z]{4}$/.test(type))throw new Error('Cấu trúc PNG không hợp lệ.');
    if(crc32(data,i+4,i+8+len)!==data.readUInt32BE(i+8+len))throw new Error('PNG có dữ liệu bị lỗi.');
    if(!header){if(type!=='IHDR'||len!==13)throw new Error('PNG thiếu thông số đầu ảnh.');validSize(data.readUInt32BE(i+8),data.readUInt32BE(i+12));header=true;}
    if(type==='IDAT')hasData=true;
    if(keep.has(type))out.push(data.subarray(i,i+len+12));
    i+=len+12;
    if(type==='IEND'){if(len!==0)throw new Error('PNG thiếu phần kết thúc.');hasEnd=true;break;}
  }
  if(!header||!hasData||!hasEnd)throw new Error('Ảnh PNG chưa hoàn chỉnh.');
  return {extension:'png',mime:'image/png',data:Buffer.concat(out)};
}
function sanitizeImage(input,mime){
  if(!Buffer.isBuffer(input)||input.length===0||input.length>MAX_BYTES)throw new Error('Mỗi ảnh cần nhỏ hơn hoặc bằng 3 MB.');
  if(mime==='image/jpeg')return normalizeJpeg(input);
  if(mime==='image/png')return normalizePng(input);
  throw new Error('Chỉ chấp nhận JPG hoặc PNG.');
}
module.exports={sanitizeImage,MAX_BYTES};
