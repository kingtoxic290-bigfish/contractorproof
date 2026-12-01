export type ScanResult = {
  scanned: boolean;
  infected: boolean;
  threat?: string;
  scanner: string;
};

export interface MalwareScanner {
  scan(buffer: Buffer, originalName: string): Promise<ScanResult>;
  isAvailable(): Promise<boolean>;
}
