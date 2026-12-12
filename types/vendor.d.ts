/**
 * Declarations for the few parts of untyped packages we use (instead of extra @types packages).
 */
declare module 'qrcode' {
  interface QRCodeOptions {
    errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H';
    /** 1–40; the smallest that fits when left out, an error when too small. */
    version?: number;
  }
  /** The symbol: `size`×`size` modules row by row, 1 = dark. */
  interface QRCodeSymbol {
    version: number;
    modules: { size: number; data: Uint8Array };
  }
  const QRCode: {
    create(text: string, options?: QRCodeOptions): QRCodeSymbol;
  };
  export default QRCode;
}
