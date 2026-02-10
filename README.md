# Ultra Doc-Intelligence

AI-powered logistics document analysis system using RAG (Retrieval-Augmented Generation) with Gemini 2.0 Flash.

## 📋 Overview

Ultra Doc-Intelligence is a full-stack application that enables intelligent question-answering and structured data extraction from logistics documents (Rate Confirmations, BOLs, Shipment Instructions, Invoices, etc.). Built with Next.js 16 (frontend) and FastAPI (backend), it leverages Google's Gemini AI for embeddings and generation.

---

## 🏗️ Architecture

### System Components

```
┌─────────────────────────────────────────────────────────────┐
│                      Frontend (Next.js 16)                  │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐     │
│  │   Document   │  │   Question   │  │  Structured  │     │
│  │    Upload    │  │    Answer    │  │  Extraction  │     │
│  └──────────────┘  └──────────────┘  └──────────────┘     │
└─────────────────────────────────────────────────────────────┘
                            ↓ HTTP/REST
┌─────────────────────────────────────────────────────────────┐
│                    Backend (FastAPI)                        │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐     │
│  │ Text Extract │  │   Chunking   │  │  Embeddings  │     │
│  │ PDF/DOCX/TXT │  │   Strategy   │  │  (Gemini)    │     │
│  └──────────────┘  └──────────────┘  └──────────────┘     │
│                                                             │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐     │
│  │  Retrieval   │  │  Confidence  │  │  Guardrails  │     │
│  │   (Cosine)   │  │   Scoring    │  │   System     │     │
│  └──────────────┘  └──────────────┘  └──────────────┘     │
└─────────────────────────────────────────────────────────────┘
                            ↓
┌─────────────────────────────────────────────────────────────┐
│                  Google Gemini AI API                       │
│  • gemini-2.0-flash (LLM)                                   │
│  • gemini-embedding-001 (Embeddings)                        │
└─────────────────────────────────────────────────────────────┘
```

### Data Flow

1. **Upload Phase**
   - User uploads document (PDF/DOCX/TXT)
   - Backend extracts raw text
   - Text is chunked using paragraph-aware strategy
   - Each chunk is embedded using `gemini-embedding-001`
   - Document stored in-memory with vector embeddings

2. **Query Phase (Q&A)**
   - User asks a question
   - Question is embedded using `gemini-embedding-001` (task_type: `retrieval_query`)
   - Top-K chunks retrieved via cosine similarity
   - Context + question sent to `gemini-2.0-flash`
   - Answer generated with confidence scoring and guardrails

3. **Extraction Phase**
   - User requests structured data extraction
   - Full document text sent to `gemini-2.0-flash` with JSON schema
   - LLM extracts shipment fields (shipper, consignee, dates, rate, etc.)
   - Returns structured JSON with completeness metrics

---

## 🧩 Chunking Strategy

### Approach: **Paragraph-Aware Semantic Chunking with Overlap**

```python
CHUNK_SIZE = 500 characters
CHUNK_OVERLAP = 100 characters
```

### Algorithm

1. **Normalize Text**: Convert all line endings to `\n`
2. **Split by Paragraphs**: Use regex `\n{2,}` to identify paragraph boundaries
3. **Build Chunks**:
   - Accumulate paragraphs until reaching `CHUNK_SIZE`
   - When limit reached, save chunk and create overlap
   - Overlap: Last 100 characters of previous chunk prepended to next chunk
4. **Preserve Context**: Overlap ensures semantic continuity across chunk boundaries

### Why This Strategy?

| Aspect | Benefit |
|--------|---------|
| **Paragraph-aware** | Preserves semantic units (doesn't split mid-sentence) |
| **Overlap** | Prevents context loss at chunk boundaries |
| **Fixed size** | Predictable embedding costs and retrieval performance |
| **Simple** | No dependency on NLP libraries; fast and reliable |

### Example

```
Original Text:
"Shipper: ABC Corp\nAddress: 123 Main St\n\nConsignee: XYZ Ltd\nAddress: 456 Oak Ave"

Chunks:
Chunk 0: "Shipper: ABC Corp\nAddress: 123 Main St\n\nConsignee: XYZ Ltd"
Chunk 1: "...XYZ Ltd\nAddress: 456 Oak Ave"  (overlap from previous chunk)
```

---

## 🔍 Retrieval Method

### Vector Similarity Search

**Embedding Model**: `gemini-embedding-001` (768-dimensional vectors)

**Similarity Metric**: Cosine Similarity

```python
cosine_similarity(a, b) = (a · b) / (||a|| × ||b||)
```

### Retrieval Pipeline

1. **Query Embedding**
   - User question → `gemini-embedding-001` (task_type: `retrieval_query`)
   - Produces 768-dim query vector

2. **Similarity Computation**
   - Compare query vector against all document chunk embeddings
   - Calculate cosine similarity for each chunk

3. **Filtering & Ranking**
   - Filter chunks with similarity < `SIMILARITY_THRESHOLD` (0.3)
   - Sort remaining chunks by similarity (descending)
   - Return top-K chunks (default: 5)

4. **Context Assembly**
   - Concatenate retrieved chunks with similarity scores
   - Format as numbered sources for LLM context

### Retrieval Parameters

| Parameter | Value | Purpose |
|-----------|-------|---------|
| `SIMILARITY_THRESHOLD` | 0.3 | Minimum relevance score to include chunk |
| `top_k` | 5 | Maximum chunks to retrieve |
| `task_type` (query) | `retrieval_query` | Optimizes embedding for search queries |
| `task_type` (document) | `retrieval_document` | Optimizes embedding for document content |

---

## 🛡️ Guardrails

### Multi-Layer Safety System

#### 1. **Retrieval Guardrails**

**NO_RELEVANT_CHUNKS**
- Triggered when no chunks meet similarity threshold
- Returns: "Not found in document" message
- Prevents hallucination when question is out of scope

#### 2. **Confidence Guardrails**

**LOW_CONFIDENCE**
- Triggered when confidence score < 0.3
- Prepends warning to answer: `[Low Confidence Warning]`
- Alerts user to potentially unreliable answer

#### 3. **Prompt-Based Guardrails**

**Strict Instruction Set**
```
CRITICAL RULES:
- ONLY use information from the provided context to answer
- If the answer is not in the context, say "Not found in document"
- NEVER make up or infer information not explicitly stated
- Be concise and factual
- Quote specific values exactly as they appear
```

#### 4. **Response Validation**

**NOT_IN_DOCUMENT**
- Detects phrases like "not found in document" in LLM response
- Flags answer as potentially incomplete
- Prevents speculative answers

### Guardrail Decision Tree

```
Question Received
    ↓
Retrieve Chunks
    ↓
Chunks Found? ──NO──> Return "NO_RELEVANT_CHUNKS"
    ↓ YES
Generate Answer
    ↓
Compute Confidence
    ↓
Confidence < 0.3? ──YES──> Add "LOW_CONFIDENCE" warning
    ↓ NO
Answer contains "not found"? ──YES──> Flag "NOT_IN_DOCUMENT"
    ↓ NO
Return "PASS" (safe answer)
```

---

## 📊 Confidence Scoring Method

### Multi-Factor Confidence Score

**Formula**:
```
confidence = (retrieval_similarity × 0.5) + (chunk_agreement × 0.25) + (answer_coverage × 0.25)
```

### Components

#### 1. **Retrieval Similarity** (50% weight)

Measures how well retrieved chunks match the query.

```python
avg_similarity = mean([chunk1_sim, chunk2_sim, ..., chunkN_sim])
retrieval_similarity = min(avg_similarity / 0.7, 1.0)
```

- Normalizes average similarity to 0.7 baseline
- High similarity → high confidence in source relevance

#### 2. **Chunk Agreement** (25% weight)

Measures consistency across retrieved chunks.

```python
chunk_agreement = 1 - (max_similarity - min_similarity)
```

- If all chunks have similar scores → high agreement → consistent context
- Large spread → conflicting sources → lower confidence

#### 3. **Answer Coverage** (25% weight)

Measures if answer is appropriately sized relative to source material.

```python
total_source_length = sum(len(chunk.text) for chunk in retrieved_chunks)
answer_ratio = min(len(answer) / (total_source_length × 0.1), 1)
answer_coverage = min(answer_ratio × 2, 1)
```

- Penalizes answers that are too short (likely incomplete)
- Rewards answers that extract meaningful information

### Confidence Labels

| Score Range | Label | Interpretation |
|-------------|-------|----------------|
| 0.7 - 1.0 | **HIGH** | Strong evidence, reliable answer |
| 0.4 - 0.69 | **MEDIUM** | Moderate evidence, review recommended |
| 0.0 - 0.39 | **LOW** | Weak evidence, answer may be unreliable |

### Example Calculation

```
Retrieved Chunks: 3
Similarities: [0.82, 0.78, 0.75]
Answer Length: 150 chars
Total Source Length: 1200 chars

retrieval_similarity = (0.82 + 0.78 + 0.75) / 3 / 0.7 = 1.12 → capped at 1.0
chunk_agreement = 1 - (0.82 - 0.75) = 0.93
answer_coverage = min((150 / 120) × 2, 1) = 1.0

confidence = (1.0 × 0.5) + (0.93 × 0.25) + (1.0 × 0.25) = 0.98
label = "HIGH"
```

---

## ⚠️ Failure Cases

### 1. **Cross-Document Questions**

**Scenario**: User asks about information spanning multiple documents  
**Failure**: System only searches current document  
**Example**: "Compare rates between this BOL and the previous one"  
**Impact**: Returns "Not found in document" even if question is valid

### 2. **Numerical Reasoning**

**Scenario**: Questions requiring calculations  
**Failure**: LLM may hallucinate calculations or refuse to compute  
**Example**: "What is the total cost including fuel surcharge?"  
**Impact**: Incorrect answers or "Not found in document" for derivable information

### 3. **Chunk Boundary Splits**

**Scenario**: Critical information split across chunk boundary  
**Failure**: Despite overlap, key context may be fragmented  
**Example**: Table row split between chunks  
**Impact**: Incomplete or incorrect extraction

### 4. **Low-Quality Scans**

**Scenario**: PDF from poor-quality scan with OCR errors  
**Failure**: Text extraction produces garbled text  
**Example**: "Sh1pper: AB€ C0rp" instead of "Shipper: ABC Corp"  
**Impact**: Embeddings don't match queries, retrieval fails

### 5. **Ambiguous References**

**Scenario**: Document uses pronouns or implicit references  
**Failure**: LLM cannot resolve references without full document context  
**Example**: "What is their address?" (when "their" refers to entity mentioned earlier)  
**Impact**: Retrieval may miss context, answer incomplete

### 6. **Large Documents**

**Scenario**: Document exceeds 10MB or has 1000+ chunks  
**Failure**: Upload rejected or slow embedding generation  
**Example**: 200-page contract PDF  
**Impact**: System unusable for large documents

### 7. **Domain-Specific Jargon**

**Scenario**: Highly specialized logistics terminology  
**Failure**: Embeddings may not capture semantic similarity  
**Example**: "NMFC class" vs "freight classification"  
**Impact**: Relevant chunks not retrieved despite semantic equivalence

---

## 💡 Improvement Ideas

### Short-Term (Quick Wins)

1. **Hybrid Chunking**
   - Add sentence-level chunking for tables/lists
   - Detect and preserve table structures
   - **Impact**: Better extraction from structured data

2. **Query Expansion**
   - Expand user queries with synonyms (e.g., "shipper" → "sender, origin, consignor")
   - Use LLM to rephrase ambiguous questions
   - **Impact**: Improved retrieval recall

3. **Metadata Filtering**
   - Tag chunks with metadata (page number, section, data type)
   - Filter retrieval by metadata (e.g., "only search financial sections")
   - **Impact**: More precise retrieval

4. **Streaming Responses**
   - Stream LLM answers to frontend in real-time
   - **Impact**: Better UX for long answers

### Medium-Term (Feature Enhancements)

5. **Multi-Document Search**
   - Allow queries across all uploaded documents
   - Implement document-level ranking
   - **Impact**: Cross-document analysis capabilities

6. **Persistent Storage**
   - Replace in-memory store with vector database (Pinecone, Weaviate, Chroma)
   - **Impact**: Scalability, persistence across restarts

7. **Advanced Confidence Metrics**
   - Add citation verification (check if answer quotes are in sources)
   - Implement answer consistency checks (ask same question multiple times)
   - **Impact**: More reliable confidence scores

8. **OCR Preprocessing**
   - Integrate OCR correction for scanned PDFs (Tesseract, Google Vision API)
   - **Impact**: Handle low-quality scans

9. **Fine-Tuned Embeddings**
   - Fine-tune embedding model on logistics domain data
   - **Impact**: Better semantic understanding of domain terms

### Long-Term (Architectural Changes)

10. **Agentic Workflow**
    - Implement multi-step reasoning (plan → retrieve → verify → answer)
    - Add tool use (calculator for numerical questions)
    - **Impact**: Handle complex reasoning tasks

11. **Feedback Loop**
    - Collect user feedback (thumbs up/down on answers)
    - Retrain/fine-tune models based on feedback
    - **Impact**: Continuous improvement

12. **Graph-Based Retrieval**
    - Build knowledge graph from document entities
    - Use graph traversal for multi-hop reasoning
    - **Impact**: Answer complex relational questions

13. **Real-Time Collaboration**
    - Multi-user document annotation and Q&A
    - Shared document libraries
    - **Impact**: Team collaboration features

14. **Explainability Dashboard**
    - Visualize chunk retrieval process
    - Show similarity heatmaps
    - Highlight source text used in answer
    - **Impact**: Trust and debugging

---

## 🚀 Getting Started

### Prerequisites

- **Node.js** 18+ (for frontend)
- **Python** 3.9+ (for backend)
- **Google Gemini API Key** ([Get one here](https://aistudio.google.com/app/apikey))

### Installation

#### 1. Backend Setup

```bash
cd backend
pip install -r requirements.txt
```

Create `.env` file in `backend/` directory:

```env
GEMINI_API_KEY=your_gemini_api_key_here
```

Run backend:

```bash
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

Backend will be available at `http://localhost:8000`

#### 2. Frontend Setup

```bash
# From project root
pnpm install
```

Create `.env.local` file in **project root**:

```env
GEMINI_API_KEY=your_gemini_api_key_here
```

Run frontend:

```bash
pnpm dev
```

Frontend will be available at `http://localhost:3000`

### Usage

1. **Upload Document**: Upload a PDF, DOCX, or TXT logistics document
2. **Ask Questions**: Navigate to "Ask Questions" tab and query the document
3. **Extract Data**: Navigate to "Extract Data" tab to get structured JSON output

---

## 📁 Project Structure

```
Ultrashiptms-assignment/
├── app/                      # Next.js app directory (frontend)
│   ├── api/                  # API route handlers (Next.js API routes)
│   ├── globals.css           # Global styles
│   ├── layout.tsx            # Root layout
│   └── page.tsx              # Main page component
├── backend/                  # FastAPI backend
│   ├── main.py               # Backend server (RAG logic)
│   └── requirements.txt      # Python dependencies
├── components/               # React components
│   ├── document-upload.tsx   # Document upload UI
│   ├── question-answer.tsx   # Q&A interface
│   ├── structured-extraction.tsx  # Data extraction UI
│   └── ui/                   # shadcn/ui components
├── lib/                      # Utility libraries
│   ├── document-processor.ts # Document processing logic (mirrors backend)
│   └── utils.ts              # Helper functions
├── public/                   # Static assets
├── styles/                   # Additional styles
├── .env.local                # Frontend environment variables (CREATE THIS)
├── backend/.env              # Backend environment variables (CREATE THIS)
├── package.json              # Frontend dependencies
├── next.config.mjs           # Next.js configuration
├── tailwind.config.ts        # Tailwind CSS configuration
└── tsconfig.json             # TypeScript configuration
```

---

## 🔑 Environment Variables

### Frontend (`.env.local` in project root)

```env
GEMINI_API_KEY=your_gemini_api_key_here
```

### Backend (`backend/.env`)

```env
GEMINI_API_KEY=your_gemini_api_key_here
```

> **Note**: Both frontend and backend need the same API key. The frontend uses it for client-side processing (optional), while the backend uses it for all RAG operations.

---

## 🧪 API Endpoints

### `POST /api/upload`
Upload and process a document.

**Request**: `multipart/form-data` with file  
**Response**:
```json
{
  "documentId": "uuid",
  "filename": "document.pdf",
  "chunkCount": 15,
  "textLength": 5432,
  "uploadedAt": "2024-01-01T00:00:00",
  "message": "Document processed successfully"
}
```

### `POST /api/ask`
Ask a question about a document.

**Request**:
```json
{
  "documentId": "uuid",
  "question": "What is the shipper name?"
}
```

**Response**:
```json
{
  "answer": "ABC Corporation",
  "sources": [
    {
      "text": "Shipper: ABC Corporation\nAddress: ...",
      "similarity": 0.89,
      "chunkIndex": 2
    }
  ],
  "confidence": {
    "score": 0.85,
    "breakdown": {
      "retrievalSimilarity": 0.89,
      "chunkAgreement": 0.92,
      "answerCoverage": 0.75
    },
    "label": "HIGH"
  },
  "guardrail": "PASS"
}
```

### `POST /api/extract`
Extract structured data from a document.

**Request**:
```json
{
  "documentId": "uuid"
}
```

**Response**:
```json
{
  "data": {
    "shipment_id": "SH-12345",
    "shipper": "ABC Corp",
    "consignee": "XYZ Ltd",
    "pickup_datetime": "2024-01-15T08:00:00",
    "delivery_datetime": "2024-01-17T17:00:00",
    "equipment_type": "53' Dry Van",
    "mode": "FTL",
    "rate": 1250.00,
    "currency": "USD",
    "weight": "42,000 lbs",
    "carrier_name": "Swift Transport"
  },
  "extractionStats": {
    "fieldsExtracted": 11,
    "totalFields": 11,
    "completeness": 100
  },
  "documentFilename": "rate_confirmation.pdf"
}
```

### `GET /api/documents`
List all uploaded documents.

**Response**:
```json
{
  "documents": [
    {
      "id": "uuid",
      "filename": "document.pdf",
      "uploadedAt": "2024-01-01T00:00:00"
    }
  ]
}
```

### `GET /api/health`
Health check endpoint.

**Response**:
```json
{
  "status": "ok",
  "model": "gemini-2.0-flash"
}
```

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|------------|
| **Frontend** | Next.js 16, React 19, TypeScript |
| **UI Components** | shadcn/ui, Radix UI, Tailwind CSS |
| **Backend** | FastAPI, Python 3.9+ |
| **LLM** | Google Gemini 2.0 Flash |
| **Embeddings** | gemini-embedding-001 |
| **Document Parsing** | PyMuPDF (PDF), python-docx (DOCX) |
| **Storage** | In-memory (dict/Map) |

---

## 📝 License

This project was created as a proof-of-concept assignment.

---

## 🙋 Support

For questions or issues, please refer to the codebase documentation or contact the development team.
