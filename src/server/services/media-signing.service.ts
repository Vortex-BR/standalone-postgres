import { createHmac, timingSafeEqual } from 'node:crypto';

export class MediaSigningService {
  constructor(private readonly secret: string) {}

  sign(fileName: string, expires: number): { expires: number; signature: string } {
    return {
      expires,
      signature: this.signature(fileName, expires),
    };
  }

  verify(
    fileName: string,
    expires: number,
    signature: string,
    now = Math.floor(Date.now() / 1000),
  ): boolean {
    if (!Number.isSafeInteger(expires) || expires < now) return false;
    const expected = Buffer.from(this.signature(fileName, expires));
    const received = Buffer.from(signature);
    return expected.length === received.length && timingSafeEqual(expected, received);
  }

  private signature(fileName: string, expires: number): string {
    return createHmac('sha256', this.secret)
      .update(`${fileName}:${expires}`)
      .digest('base64url');
  }
}
