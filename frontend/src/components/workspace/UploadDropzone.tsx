"use client";

import { useRef, useState } from "react";
import { FileUp, Loader2 } from "lucide-react";

interface UploadDropzoneProps {
  onUpload: (files: File[]) => Promise<void>;
  isUploading: boolean;
}

export function UploadDropzone({ onUpload, isUploading }: UploadDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const csvs = Array.from(fileList).filter((f) => f.name.toLowerCase().endsWith(".csv"));
    if (csvs.length > 0) {
      await onUpload(csvs);
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={async (e) => {
        e.preventDefault();
        setDragActive(false);
        await handleFiles(e.dataTransfer.files);
      }}
      onClick={() => inputRef.current?.click()}
      className={`cursor-pointer rounded-3xl border-2 border-dashed p-8 text-center transition backdrop-blur-xl ${
        dragActive
          ? "border-cyan-500 bg-sky-100/70"
          : "border-cyan-300 bg-sky-50/60 hover:border-cyan-500"
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".csv"
        multiple
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />

      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl accent-gradient text-white shadow-sm">
        {isUploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <FileUp className="h-5 w-5" />}
      </div>
      <h3 className="mt-3 text-sm font-bold text-[#06303b]">
        {isUploading ? "Validating, Cleaning & Profiling CSVs..." : "Drop one or more CSV files here"}
      </h3>
      <p className="mt-1 text-xs text-[#3b6f7e]">
        Supports multi-file relational analysis (e.g., orders.csv, customers.csv, products.csv)
      </p>
    </div>
  );
}
