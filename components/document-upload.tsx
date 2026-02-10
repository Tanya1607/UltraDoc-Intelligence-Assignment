"use client";

import React from "react"

import { useCallback, useState } from "react";
import { Upload, FileText, CheckCircle, Loader2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

interface UploadResult {
  documentId: string;
  filename: string;
  chunkCount: number;
  textLength: number;
}

interface DocumentUploadProps {
  onUploadComplete: (result: UploadResult) => void;
}

export function DocumentUpload({ onUploadComplete }: DocumentUploadProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadedFile, setUploadedFile] = useState<UploadResult | null>(null);

  const handleUpload = useCallback(
    async (file: File) => {
      setIsUploading(true);
      setError(null);

      try {
        const formData = new FormData();
        formData.append("file", file);

        const backendUrl = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8000";
        const res = await fetch(`${backendUrl}/api/upload`, {
          method: "POST",
          body: formData,
        });

        const data = await res.json();

        if (!res.ok) {
          throw new Error(data.error || data.detail || "Upload failed");
        }

        const result: UploadResult = {
          documentId: data.documentId,
          filename: data.filename,
          chunkCount: data.chunkCount,
          textLength: data.textLength,
        };

        setUploadedFile(result);
        onUploadComplete(result);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Upload failed");
      } finally {
        setIsUploading(false);
      }
    },
    [onUploadComplete]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      const file = e.dataTransfer.files[0];
      if (file) handleUpload(file);
    },
    [handleUpload]
  );

  const handleFileSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) handleUpload(file);
    },
    [handleUpload]
  );

  return (
    <Card className="border-2 border-dashed border-border bg-card text-card-foreground">
      <CardContent className="p-0">
        <div
          className={`flex flex-col items-center justify-center gap-4 p-8 transition-colors ${isDragging ? "bg-primary/5" : ""
            }`}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
        >
          {isUploading ? (
            <>
              <Loader2 className="h-10 w-10 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground">
                Processing document... Extracting text, chunking, and generating
                embeddings.
              </p>
            </>
          ) : uploadedFile ? (
            <>
              <CheckCircle className="h-10 w-10 text-accent" />
              <div className="text-center">
                <p className="font-medium text-foreground">
                  {uploadedFile.filename}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {uploadedFile.chunkCount} chunks created from{" "}
                  {uploadedFile.textLength.toLocaleString()} characters
                </p>
              </div>
              <label htmlFor="file-reupload">
                <Button
                  variant="outline"
                  size="sm"
                  asChild
                  className="cursor-pointer bg-transparent"
                >
                  <span>Upload Different Document</span>
                </Button>
                <input
                  id="file-reupload"
                  type="file"
                  accept=".pdf,.docx,.txt"
                  onChange={handleFileSelect}
                  className="sr-only"
                />
              </label>
            </>
          ) : (
            <>
              <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-primary/10">
                <Upload className="h-7 w-7 text-primary" />
              </div>
              <div className="text-center">
                <p className="font-medium text-foreground">
                  Drop your logistics document here
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Supports PDF, DOCX, and TXT files (max 10MB)
                </p>
              </div>
              <label htmlFor="file-upload">
                <Button asChild className="cursor-pointer">
                  <span>
                    <FileText className="mr-2 h-4 w-4" />
                    Select File
                  </span>
                </Button>
                <input
                  id="file-upload"
                  type="file"
                  accept=".pdf,.docx,.txt"
                  onChange={handleFileSelect}
                  className="sr-only"
                />
              </label>
            </>
          )}

          {error && (
            <p className="text-sm text-destructive">{error}</p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
