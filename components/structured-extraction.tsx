"use client";

import { useState } from "react";
import { Database, Loader2, CheckCircle, XCircle, Copy, Check } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface ShipmentData {
  shipment_id: string | null;
  shipper: string | null;
  consignee: string | null;
  pickup_datetime: string | null;
  delivery_datetime: string | null;
  equipment_type: string | null;
  mode: string | null;
  rate: number | null;
  currency: string | null;
  weight: string | null;
  carrier_name: string | null;
}

interface ExtractionResult {
  data: ShipmentData;
  extractionStats: {
    fieldsExtracted: number;
    totalFields: number;
    completeness: number;
  };
  documentFilename: string;
}

interface StructuredExtractionProps {
  documentId: string;
  filename: string;
}

const FIELD_LABELS: Record<keyof ShipmentData, string> = {
  shipment_id: "Shipment ID",
  shipper: "Shipper",
  consignee: "Consignee",
  pickup_datetime: "Pickup Date/Time",
  delivery_datetime: "Delivery Date/Time",
  equipment_type: "Equipment Type",
  mode: "Mode",
  rate: "Rate",
  currency: "Currency",
  weight: "Weight",
  carrier_name: "Carrier Name",
};

export function StructuredExtraction({
  documentId,
  filename,
}: StructuredExtractionProps) {
  const [isExtracting, setIsExtracting] = useState(false);
  const [result, setResult] = useState<ExtractionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleExtract = async () => {
    setIsExtracting(true);
    setError(null);
    setResult(null);

    try {
      const backendUrl = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8000";
      const res = await fetch(`${backendUrl}/api/extract`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.detail || "Extraction failed");

      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Extraction failed");
    } finally {
      setIsExtracting(false);
    }
  };

  const handleCopy = async () => {
    if (!result?.data) return;
    await navigator.clipboard.writeText(JSON.stringify(result.data, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex flex-col gap-4">
      <Card className="bg-card text-card-foreground">
        <CardContent className="flex items-center justify-between p-4">
          <div>
            <p className="font-medium text-foreground">
              Structured Data Extraction
            </p>
            <p className="text-sm text-muted-foreground">
              Extract shipment fields from: {filename}
            </p>
          </div>
          <Button
            onClick={handleExtract}
            disabled={isExtracting}
          >
            {isExtracting ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Database className="mr-2 h-4 w-4" />
            )}
            {isExtracting ? "Extracting..." : "Extract Data"}
          </Button>
        </CardContent>
      </Card>

      {error && (
        <Card className="border-destructive bg-destructive/5 text-foreground">
          <CardContent className="p-4">
            <p className="text-sm text-destructive">{error}</p>
          </CardContent>
        </Card>
      )}

      {result && (
        <Card className="bg-card text-card-foreground">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base text-foreground">
                Extracted Shipment Data
              </CardTitle>
              <div className="flex items-center gap-2">
                <Badge
                  className={
                    result.extractionStats.completeness >= 70
                      ? "bg-accent text-accent-foreground"
                      : result.extractionStats.completeness >= 40
                        ? "bg-[hsl(43,74%,50%)] text-foreground"
                        : "bg-destructive text-destructive-foreground"
                  }
                >
                  {result.extractionStats.completeness}% complete
                </Badge>
                <span className="text-xs text-muted-foreground">
                  {result.extractionStats.fieldsExtracted}/
                  {result.extractionStats.totalFields} fields
                </span>
              </div>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 pt-0">
            {/* Field table */}
            <div className="overflow-hidden rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-muted">
                    <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">
                      Field
                    </th>
                    <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">
                      Value
                    </th>
                    <th className="px-4 py-2.5 text-center font-medium text-muted-foreground">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {(
                    Object.entries(FIELD_LABELS) as [
                      keyof ShipmentData,
                      string,
                    ][]
                  ).map(([key, label]) => {
                    const value = result.data[key];
                    const hasValue = value !== null && value !== undefined;
                    return (
                      <tr key={key} className="border-t border-border">
                        <td className="px-4 py-2.5 font-medium text-foreground">
                          {label}
                        </td>
                        <td className="px-4 py-2.5 text-foreground">
                          {hasValue ? (
                            <span className="font-mono text-sm">
                              {String(value)}
                            </span>
                          ) : (
                            <span className="text-muted-foreground italic">
                              null
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          {hasValue ? (
                            <CheckCircle className="mx-auto h-4 w-4 text-accent" />
                          ) : (
                            <XCircle className="mx-auto h-4 w-4 text-muted-foreground" />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Raw JSON */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-medium text-foreground">
                  Raw JSON
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleCopy}
                  className="text-muted-foreground"
                >
                  {copied ? (
                    <Check className="mr-1 h-3 w-3" />
                  ) : (
                    <Copy className="mr-1 h-3 w-3" />
                  )}
                  {copied ? "Copied" : "Copy"}
                </Button>
              </div>
              <pre className="overflow-x-auto rounded-lg bg-muted p-4 text-xs leading-relaxed text-foreground">
                {JSON.stringify(result.data, null, 2)}
              </pre>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
