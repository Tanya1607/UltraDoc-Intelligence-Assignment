"use client";

import React from "react"

import { useState } from "react";
import { Send, Loader2, ShieldCheck, ShieldAlert, ShieldX, BookOpen } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";

interface Source {
  text: string;
  similarity: number;
  chunkIndex: number;
}

interface Confidence {
  score: number;
  breakdown: {
    retrievalSimilarity: number;
    chunkAgreement: number;
    answerCoverage: number;
  };
  label: "HIGH" | "MEDIUM" | "LOW";
}

interface AnswerResult {
  answer: string;
  sources: Source[];
  confidence: Confidence;
  guardrail: string;
}

interface QuestionAnswerProps {
  documentId: string;
  filename: string;
}

const EXAMPLE_QUESTIONS = [
  "What is the carrier rate?",
  "When is pickup scheduled?",
  "Who is the consignee?",
  "What is the shipment weight?",
  "What equipment type is required?",
];

export function QuestionAnswer({ documentId, filename }: QuestionAnswerProps) {
  const [question, setQuestion] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showSources, setShowSources] = useState(false);

  const handleAsk = async (q?: string) => {
    const questionToAsk = q || question;
    if (!questionToAsk.trim()) return;

    setIsLoading(true);
    setError(null);
    setResult(null);

    try {
      const backendUrl = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8000";
      const res = await fetch(`${backendUrl}/api/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId, question: questionToAsk }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.detail || "Failed to get answer");

      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to get answer");
    } finally {
      setIsLoading(false);
    }
  };

  const getConfidenceBadge = (confidence: Confidence) => {
    const variants: Record<string, { className: string; icon: React.ReactNode }> = {
      HIGH: {
        className: "bg-accent text-accent-foreground",
        icon: <ShieldCheck className="mr-1 h-3 w-3" />,
      },
      MEDIUM: {
        className: "bg-[hsl(43,74%,50%)] text-foreground",
        icon: <ShieldAlert className="mr-1 h-3 w-3" />,
      },
      LOW: {
        className: "bg-destructive text-destructive-foreground",
        icon: <ShieldX className="mr-1 h-3 w-3" />,
      },
    };
    const v = variants[confidence.label];
    return (
      <Badge className={v.className}>
        {v.icon}
        {confidence.label} ({(confidence.score * 100).toFixed(0)}%)
      </Badge>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Question Input */}
      <Card className="bg-card text-card-foreground">
        <CardContent className="p-4">
          <div className="flex flex-col gap-3">
            <label className="text-sm font-medium text-foreground" htmlFor="question-input">
              Ask about: {filename}
            </label>
            <div className="flex gap-2">
              <input
                id="question-input"
                type="text"
                placeholder="e.g., What is the carrier rate?"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleAsk()}
                className="flex-1 rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                disabled={isLoading}
              />
              <Button onClick={() => handleAsk()} disabled={isLoading || !question.trim()}>
                {isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                <span className="sr-only">Send question</span>
              </Button>
            </div>
            {/* Example questions */}
            <div className="flex flex-wrap gap-2">
              {EXAMPLE_QUESTIONS.map((eq) => (
                <button
                  key={eq}
                  onClick={() => {
                    setQuestion(eq);
                    handleAsk(eq);
                  }}
                  className="rounded-md bg-secondary px-2.5 py-1 text-xs text-secondary-foreground transition-colors hover:bg-secondary/80"
                  disabled={isLoading}
                  type="button"
                >
                  {eq}
                </button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Error */}
      {error && (
        <Card className="border-destructive bg-destructive/5 text-foreground">
          <CardContent className="p-4">
            <p className="text-sm text-destructive">{error}</p>
          </CardContent>
        </Card>
      )}

      {/* Answer */}
      {result && (
        <Card className="bg-card text-card-foreground">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base text-foreground">Answer</CardTitle>
              <div className="flex items-center gap-2">
                {getConfidenceBadge(result.confidence)}
                {result.guardrail !== "PASS" && (
                  <Badge
                    variant="outline"
                    className="border-destructive/50 text-destructive"
                  >
                    {result.guardrail.split(":")[0]}
                  </Badge>
                )}
              </div>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 pt-0">
            {/* Main answer */}
            <div className="rounded-lg bg-muted p-4">
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                {result.answer}
              </p>
            </div>

            {/* Confidence Breakdown */}
            <div className="grid grid-cols-3 gap-3">
              <div className="flex flex-col items-center rounded-lg border border-border bg-background p-3">
                <span className="text-xs text-muted-foreground">Retrieval</span>
                <span className="mt-1 text-lg font-semibold text-foreground">
                  {(result.confidence.breakdown.retrievalSimilarity * 100).toFixed(0)}%
                </span>
              </div>
              <div className="flex flex-col items-center rounded-lg border border-border bg-background p-3">
                <span className="text-xs text-muted-foreground">Agreement</span>
                <span className="mt-1 text-lg font-semibold text-foreground">
                  {(result.confidence.breakdown.chunkAgreement * 100).toFixed(0)}%
                </span>
              </div>
              <div className="flex flex-col items-center rounded-lg border border-border bg-background p-3">
                <span className="text-xs text-muted-foreground">Coverage</span>
                <span className="mt-1 text-lg font-semibold text-foreground">
                  {(result.confidence.breakdown.answerCoverage * 100).toFixed(0)}%
                </span>
              </div>
            </div>

            <Separator />

            {/* Sources Toggle */}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowSources(!showSources)}
              className="self-start text-muted-foreground"
            >
              <BookOpen className="mr-2 h-4 w-4" />
              {showSources ? "Hide" : "Show"} Sources ({result.sources.length})
            </Button>

            {showSources && (
              <div className="flex flex-col gap-2">
                {result.sources.map((source, i) => (
                  <div
                    key={`source-${source.chunkIndex}`}
                    className="rounded-lg border border-border bg-background p-3"
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-medium text-muted-foreground">
                        Chunk #{source.chunkIndex + 1}
                      </span>
                      <Badge variant="outline" className="text-xs">
                        Sim: {(source.similarity * 100).toFixed(1)}%
                      </Badge>
                    </div>
                    <p className="text-xs leading-relaxed text-muted-foreground whitespace-pre-wrap">
                      {source.text.length > 400
                        ? `${source.text.slice(0, 400)}...`
                        : source.text}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
