"""
Ultra Doc-Intelligence - FastAPI Backend
Uses Gemini 2.0 Flash for LLM and gemini-embedding-001 for embeddings.
"""

import os
import uuid
import math
import json
import re
from datetime import datetime
from typing import Optional

from dotenv import load_dotenv
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import google.generativeai as genai

# Load environment variables from .env file
load_dotenv()

# ── Configure Gemini ────────────────────────────────────────────────────
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "")
if not GEMINI_API_KEY:
    raise RuntimeError("GEMINI_API_KEY environment variable is required")

genai.configure(api_key=GEMINI_API_KEY)
llm = genai.GenerativeModel("gemini-2.0-flash")

# ── FastAPI App ─────────────────────────────────────────────────────────
app = FastAPI(title="Ultra Doc-Intelligence API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Types / Models ──────────────────────────────────────────────────────
class DocumentChunk(BaseModel):
    id: str
    text: str
    index: int
    embedding: list[float]
    document_id: str
    start_char: int
    end_char: int


class ProcessedDocument(BaseModel):
    id: str
    filename: str
    raw_text: str
    chunks: list[DocumentChunk]
    uploaded_at: str


class AskRequest(BaseModel):
    documentId: str
    question: str


class ExtractRequest(BaseModel):
    documentId: str


# ── In-Memory Document Store ───────────────────────────────────────────
document_store: dict[str, ProcessedDocument] = {}


# ── Text Extraction ────────────────────────────────────────────────────
async def extract_text(content: bytes, filename: str) -> str:
    ext = filename.lower().rsplit(".", 1)[-1] if "." in filename else ""

    if ext == "txt":
        return content.decode("utf-8", errors="replace")

    if ext == "pdf":
        import fitz  # PyMuPDF

        doc = fitz.open(stream=content, filetype="pdf")
        text_parts = []
        for page in doc:
            text_parts.append(page.get_text())
        doc.close()
        return "\n".join(text_parts)

    if ext == "docx":
        import io
        from docx import Document as DocxDocument

        doc = DocxDocument(io.BytesIO(content))
        return "\n".join(p.text for p in doc.paragraphs)

    raise ValueError(f"Unsupported file type: .{ext}. Supported: PDF, DOCX, TXT")


# ── Chunking ───────────────────────────────────────────────────────────
CHUNK_SIZE = 500
CHUNK_OVERLAP = 100


def chunk_text(text: str) -> list[str]:
    normalized = text.replace("\r\n", "\n").replace("\r", "\n")
    paragraphs = [p.strip() for p in re.split(r"\n{2,}", normalized) if p.strip()]

    chunks: list[str] = []
    current = ""

    for para in paragraphs:
        if len(current) + len(para) > CHUNK_SIZE and current:
            chunks.append(current.strip())
            overlap = current[-CHUNK_OVERLAP:]
            current = overlap + "\n\n" + para
        else:
            current = (current + "\n\n" + para) if current else para

    if current.strip():
        chunks.append(current.strip())

    if not chunks and text.strip():
        chunks.append(text.strip())

    return chunks


# ── Embeddings (Gemini) ────────────────────────────────────────────────
def generate_embedding(text: str) -> list[float]:
    result = genai.embed_content(
        model="models/gemini-embedding-001",
        content=text,
        task_type="retrieval_document",
    )
    return result["embedding"]


def generate_query_embedding(text: str) -> list[float]:
    result = genai.embed_content(
        model="models/gemini-embedding-001",
        content=text,
        task_type="retrieval_query",
    )
    return result["embedding"]


# ── Cosine Similarity ──────────────────────────────────────────────────
def cosine_similarity(a: list[float], b: list[float]) -> float:
    if len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    mag_a = math.sqrt(sum(x * x for x in a))
    mag_b = math.sqrt(sum(x * x for x in b))
    if mag_a == 0 or mag_b == 0:
        return 0.0
    return dot / (mag_a * mag_b)


# ── Retrieval ──────────────────────────────────────────────────────────
SIMILARITY_THRESHOLD = 0.3


def retrieve_relevant_chunks(
    document_id: str, query_embedding: list[float], top_k: int = 5
) -> list[dict]:
    doc = document_store.get(document_id)
    if not doc:
        return []

    scored = []
    for chunk in doc.chunks:
        sim = cosine_similarity(query_embedding, chunk.embedding)
        scored.append({"chunk": chunk, "similarity": sim})

    scored.sort(key=lambda x: x["similarity"], reverse=True)
    return [r for r in scored if r["similarity"] >= SIMILARITY_THRESHOLD][:top_k]


# ── Confidence Scoring ─────────────────────────────────────────────────
def compute_confidence(retrieval_results: list[dict], answer: str) -> dict:
    if not retrieval_results:
        return {
            "score": 0,
            "breakdown": {
                "retrievalSimilarity": 0,
                "chunkAgreement": 0,
                "answerCoverage": 0,
            },
            "label": "LOW",
        }

    similarities = [r["similarity"] for r in retrieval_results]
    avg_sim = sum(similarities) / len(similarities)
    retrieval_similarity = min(avg_sim / 0.7, 1.0)

    max_sim = max(similarities)
    min_sim = min(similarities)
    chunk_agreement = (1 - (max_sim - min_sim)) if len(similarities) > 1 else 0.5

    total_source_len = sum(len(r["chunk"].text) for r in retrieval_results)
    answer_ratio = min(len(answer) / max(total_source_len * 0.1, 1), 1)
    answer_coverage = min(answer_ratio * 2, 1)

    score = retrieval_similarity * 0.5 + chunk_agreement * 0.25 + answer_coverage * 0.25
    score = round(score, 2)

    label = "HIGH" if score >= 0.7 else ("MEDIUM" if score >= 0.4 else "LOW")

    return {
        "score": score,
        "breakdown": {
            "retrievalSimilarity": round(retrieval_similarity, 2),
            "chunkAgreement": round(chunk_agreement, 2),
            "answerCoverage": round(answer_coverage, 2),
        },
        "label": label,
    }


# ── Routes ──────────────────────────────────────────────────────────────


@app.get("/api/documents")
async def list_documents():
    docs = [
        {"id": d.id, "filename": d.filename, "uploadedAt": d.uploaded_at}
        for d in document_store.values()
    ]
    return {"documents": docs}


@app.post("/api/upload")
async def upload_document(file: UploadFile = File(...)):
    if not file.filename:
        raise HTTPException(status_code=400, detail="No file provided.")

    ext = file.filename.lower().rsplit(".", 1)[-1] if "." in file.filename else ""
    if ext not in ("pdf", "docx", "txt"):
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type: .{ext}. Supported: PDF, DOCX, TXT",
        )

    content = await file.read()

    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File too large. Max 10MB.")

    try:
        raw_text = await extract_text(content, file.filename)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

    if not raw_text.strip():
        raise HTTPException(
            status_code=400, detail="Could not extract any text from the document."
        )

    text_chunks = chunk_text(raw_text)
    document_id = str(uuid.uuid4())
    char_offset = 0
    chunks: list[DocumentChunk] = []

    for i, text in enumerate(text_chunks):
        emb = generate_embedding(text)
        start = char_offset
        char_offset += len(text)
        chunks.append(
            DocumentChunk(
                id=f"{document_id}-chunk-{i}",
                text=text,
                index=i,
                embedding=emb,
                document_id=document_id,
                start_char=start,
                end_char=char_offset,
            )
        )

    doc = ProcessedDocument(
        id=document_id,
        filename=file.filename,
        raw_text=raw_text,
        chunks=chunks,
        uploaded_at=datetime.utcnow().isoformat(),
    )
    document_store[document_id] = doc

    return {
        "documentId": doc.id,
        "filename": doc.filename,
        "chunkCount": len(doc.chunks),
        "textLength": len(doc.raw_text),
        "uploadedAt": doc.uploaded_at,
        "message": f'Document "{doc.filename}" processed successfully. {len(doc.chunks)} chunks created.',
    }


@app.post("/api/ask")
async def ask_question(req: AskRequest):
    doc = document_store.get(req.documentId)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")

    query_embedding = generate_query_embedding(req.question)
    retrieval_results = retrieve_relevant_chunks(req.documentId, query_embedding, 5)

    if not retrieval_results:
        return {
            "answer": "Not found in document. The uploaded document does not contain information relevant to your question.",
            "sources": [],
            "confidence": {
                "score": 0,
                "breakdown": {
                    "retrievalSimilarity": 0,
                    "chunkAgreement": 0,
                    "answerCoverage": 0,
                },
                "label": "LOW",
            },
            "guardrail": "NO_RELEVANT_CHUNKS",
        }

    context_text = "\n\n---\n\n".join(
        f"[Source {i + 1}] (similarity: {r['similarity']:.3f})\n{r['chunk'].text}"
        for i, r in enumerate(retrieval_results)
    )

    prompt = f"""You are a precise logistics document assistant inside a Transportation Management System (TMS).
Your ONLY job is to answer questions based STRICTLY on the provided document context.

CRITICAL RULES:
- ONLY use information from the provided context to answer
- If the answer is not in the context, say "Not found in document"
- NEVER make up or infer information not explicitly stated in the context
- Be concise and factual
- Quote specific values (dates, amounts, names) exactly as they appear in the document
- If partially found, state what you found and what is missing

Document: "{doc.filename}"

Context from document:
{context_text}

Question: {req.question}

Answer based ONLY on the above context:"""

    response = llm.generate_content(prompt)
    answer = response.text.strip()

    confidence = compute_confidence(retrieval_results, answer)

    is_low_confidence = confidence["score"] < 0.3
    guardrail = (
        "LOW_CONFIDENCE: The answer may not be reliable."
        if is_low_confidence
        else (
            "NOT_IN_DOCUMENT: The information was not found in the uploaded document."
            if "not found in document" in answer.lower()
            else "PASS"
        )
    )

    sources = [
        {
            "text": r["chunk"].text,
            "similarity": round(r["similarity"], 3),
            "chunkIndex": r["chunk"].index,
        }
        for r in retrieval_results
    ]

    return {
        "answer": f"[Low Confidence Warning] {answer}" if is_low_confidence else answer,
        "sources": sources,
        "confidence": confidence,
        "guardrail": guardrail,
    }


@app.post("/api/extract")
async def extract_data(req: ExtractRequest):
    doc = document_store.get(req.documentId)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")

    document_text = doc.raw_text[:15000]

    prompt = f"""You are a logistics document data extraction specialist.
Extract structured shipment data from the provided logistics document.

RULES:
- Extract ONLY information that is explicitly stated in the document
- Use null for any field where the information is not present or unclear
- For dates, use ISO 8601 format (YYYY-MM-DDTHH:mm:ss) if time is available, otherwise YYYY-MM-DD
- For rate, extract just the numeric value (no currency symbol)
- For currency, use standard 3-letter codes (USD, CAD, EUR, etc.)
- For weight, include the unit (e.g., "42,000 lbs", "19,051 kg")
- Be precise: do not guess or infer values that aren't in the text

You MUST respond with ONLY a valid JSON object (no markdown, no code fences) with these exact keys:
{{
  "shipment_id": string or null,
  "shipper": string or null,
  "consignee": string or null,
  "pickup_datetime": string or null,
  "delivery_datetime": string or null,
  "equipment_type": string or null,
  "mode": string or null,
  "rate": number or null,
  "currency": string or null,
  "weight": string or null,
  "carrier_name": string or null
}}

Document:
---
{document_text}
---

Extract all available fields. Use null for missing information. Respond with ONLY the JSON object:"""

    response = llm.generate_content(prompt)
    raw_text = response.text.strip()

    # Strip markdown code fences if present
    if raw_text.startswith("```"):
        raw_text = re.sub(r"^```(?:json)?\s*", "", raw_text)
        raw_text = re.sub(r"\s*```$", "", raw_text)

    try:
        data = json.loads(raw_text)
    except json.JSONDecodeError:
        # Try to find JSON in the response
        json_match = re.search(r"\{[\s\S]*\}", raw_text)
        if json_match:
            data = json.loads(json_match.group())
        else:
            raise HTTPException(
                status_code=500, detail="Failed to parse extraction response as JSON."
            )

    # Ensure all expected keys exist
    expected_keys = [
        "shipment_id", "shipper", "consignee", "pickup_datetime",
        "delivery_datetime", "equipment_type", "mode", "rate",
        "currency", "weight", "carrier_name",
    ]
    for key in expected_keys:
        if key not in data:
            data[key] = None

    fields_extracted = sum(1 for k in expected_keys if data.get(k) is not None)
    total_fields = len(expected_keys)

    return {
        "data": data,
        "extractionStats": {
            "fieldsExtracted": fields_extracted,
            "totalFields": total_fields,
            "completeness": round((fields_extracted / total_fields) * 100),
        },
        "documentFilename": doc.filename,
    }


@app.get("/api/health")
async def health():
    return {"status": "ok", "model": "gemini-2.0-flash"}
