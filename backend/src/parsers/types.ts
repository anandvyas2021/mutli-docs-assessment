export interface ParsedSegment {
  location: string;
  text: string;
}

export type UploadedDocument = Pick<
  Express.Multer.File,
  "buffer" | "originalname" | "mimetype"
>;
