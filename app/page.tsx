"use client";

import { useState } from "react";
import { DocumentUpload } from "@/components/document-upload";
import { QuestionAnswer } from "@/components/question-answer";
import { StructuredExtraction } from "@/components/structured-extraction";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FileSearch, MessageSquareText, Database, Braces } from "lucide-react";

interface UploadedDoc {
  documentId: string;
  filename: string;
  chunkCount: number;
  textLength: number;
}

export default function Home() {
  const [uploadedDoc, setUploadedDoc] = useState<UploadedDoc | null>(null);
  const [activeTab, setActiveTab] = useState("upload");

  const handleUploadComplete = (result: UploadedDoc) => {
    setUploadedDoc(result);
    setActiveTab("ask");
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-4xl items-center gap-3 px-4 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary">
            <FileSearch className="h-5 w-5 text-primary-foreground" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-foreground">
              Ultra Doc-Intelligence
            </h1>
            <p className="text-xs text-muted-foreground">
              AI-powered logistics document analysis
            </p>
          </div>
          {uploadedDoc && (
            <div className="ml-auto flex items-center gap-2 rounded-lg bg-muted px-3 py-1.5">
              <Braces className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">
                {uploadedDoc.filename} ({uploadedDoc.chunkCount} chunks)
              </span>
            </div>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-4xl px-4 py-6">
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="mb-6 w-full justify-start">
            <TabsTrigger value="upload" className="gap-2">
              <FileSearch className="h-4 w-4" />
              Upload
            </TabsTrigger>
            <TabsTrigger value="ask" disabled={!uploadedDoc} className="gap-2">
              <MessageSquareText className="h-4 w-4" />
              Ask Questions
            </TabsTrigger>
            <TabsTrigger
              value="extract"
              disabled={!uploadedDoc}
              className="gap-2"
            >
              <Database className="h-4 w-4" />
              Extract Data
            </TabsTrigger>
          </TabsList>

          <TabsContent value="upload">
            <div className="flex flex-col gap-4">
              <div>
                <h2 className="text-xl font-semibold text-foreground">
                  Upload Document
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Upload a logistics document (Rate Confirmation, BOL, Shipment
                  Instructions, Invoice, etc.) to get started. The system will
                  parse, chunk, and index it for AI-powered analysis.
                </p>
              </div>
              <DocumentUpload onUploadComplete={handleUploadComplete} />

              {/* Architecture Info */}
              <div className="rounded-lg border border-border bg-card p-4">
                <h3 className="mb-3 text-sm font-medium text-foreground">
                  How It Works
                </h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="flex flex-col gap-1">
                    <span className="text-xs font-medium text-primary">
                      1. Parse & Chunk
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Text extracted from PDF/DOCX/TXT, then split into semantic
                      chunks with overlap for context continuity.
                    </span>
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-xs font-medium text-primary">
                      2. Embed & Index
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Each chunk is embedded using OpenAI text-embedding-3-small
                      and stored in an in-memory vector index.
                    </span>
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-xs font-medium text-primary">
                      3. RAG + Guardrails
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Questions retrieve relevant chunks via cosine similarity,
                      then GPT-4o-mini answers with confidence scoring and
                      hallucination guardrails.
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="ask">
            {uploadedDoc && (
              <div className="flex flex-col gap-4">
                <div>
                  <h2 className="text-xl font-semibold text-foreground">
                    Ask Questions
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Ask natural language questions about your document. Answers
                    are grounded in retrieved context with confidence scores.
                  </p>
                </div>
                <QuestionAnswer
                  documentId={uploadedDoc.documentId}
                  filename={uploadedDoc.filename}
                />
              </div>
            )}
          </TabsContent>

          <TabsContent value="extract">
            {uploadedDoc && (
              <div className="flex flex-col gap-4">
                <div>
                  <h2 className="text-xl font-semibold text-foreground">
                    Structured Extraction
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Extract structured shipment data fields from your document as
                    JSON. Missing fields are returned as null.
                  </p>
                </div>
                <StructuredExtraction
                  documentId={uploadedDoc.documentId}
                  filename={uploadedDoc.filename}
                />
              </div>
            )}
          </TabsContent>
        </Tabs>
      </main>

      {/* Footer */}
      <footer className="border-t border-border bg-card">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3">
          <p className="text-xs text-muted-foreground">
            Ultra Doc-Intelligence POC
          </p>
          <div className="flex gap-4 text-xs text-muted-foreground">
            <span>POST /api/upload</span>
            <span>POST /api/ask</span>
            <span>POST /api/extract</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
