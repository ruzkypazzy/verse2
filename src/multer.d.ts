declare global {
  namespace Express {
    interface Request {
      file?: {
        fieldname: string;
        originalname: string;
        encoding: string;
        mimetype: string;
        size: number;
        buffer: Buffer;
      };
    }
  }
}

declare module "multer" {
  import type { RequestHandler } from "express";

  interface File {
    fieldname: string;
    originalname: string;
    encoding: string;
    mimetype: string;
    size: number;
    buffer: Buffer;
  }

  interface Multer {
    single(fieldName: string): RequestHandler;
  }

  interface Options {
    storage?: unknown;
    limits?: { fileSize?: number };
  }

  function multer(options?: Options): Multer;
  namespace multer {
    function memoryStorage(): unknown;
  }

  export = multer;
}
