# RAG, Knowledge Graphs, GraphRAG, KAG, and CAG

## How AI gets useful context

An AI model answers using what it learned during training and the context provided in a conversation. **Retrieval-Augmented Generation (RAG)** lets it use information from an external source—such as documents, databases, or APIs—when answering. The system retrieves relevant information and gives it to the model as context.

A typical RAG flow is:

1. The user asks a question.
2. The system searches a knowledge source.
3. It selects relevant information.
4. The AI uses that information to answer.

## What a knowledge graph adds

A **knowledge graph** stores facts as entities and their relationships:

> **Ali** → works at → **Lahore office** → belongs to → **Pakistan division**

This lets AI follow connections between facts, rather than only finding text that resembles the question.

## RAG, GraphRAG, and KAG

| Approach | How it provides context |
|---|---|
| **RAG** | Retrieves relevant text or data and passes it to the AI. |
| **GraphRAG** | Uses a knowledge graph to find connected facts and relationships, often alongside source text. Microsoft’s approach builds a graph from text and uses graph analysis and language models to answer questions. |
| **KAG** | OpenSPG’s *Knowledge Augmented Generation* framework combines a knowledge graph, original text, and reasoning methods for specialized knowledge tasks. |

**GraphRAG** is a broad term for graph-based RAG approaches. **KAG** refers to a specific framework, though the acronym may be used differently elsewhere.

## Common approaches, grouped by what they do

These approaches can overlap; they are not all competing alternatives.

### Different ways to find information

- **Vector RAG:** Finds text passages with meanings similar to the question.
- **Hybrid RAG:** Combines meaning-based search with keyword search.
- **GraphRAG:** Finds information by following connections between entities and facts.
- **Multimodal RAG:** Retrieves from sources such as text, images, audio, or video.
- **Structured-data RAG:** Retrieves current facts from databases or APIs, often using SQL.

### Different ways to organize or refine retrieval

- **Reranking RAG:** Reorders search results to put the most relevant evidence first.
- **Hierarchical RAG (such as RAPTOR):** Organizes information into summaries at different levels, which can help with long documents.

### Different ways to control or check retrieval

- **Agentic RAG:** An AI agent decides what to search, may use tools, and can search again.
- **Adaptive RAG:** Chooses whether retrieval is needed and how much to do based on the question.
- **Self-RAG:** Retrieves when useful, then critiques the evidence and its own answer.
- **Corrective RAG (CRAG):** Checks whether retrieved results are useful and takes corrective steps when they are weak.

## Where CAG fits

**CAG usually means Cache-Augmented Generation** in the research paper. Instead of searching at answer time, it loads a small, stable knowledge set into the model’s context and reuses the processed context. This can avoid retrieval delay, but the knowledge must fit in the context window and be refreshed when it changes.

So **CAG is an alternative to runtime retrieval**, while GraphRAG, KAG, and the RAG approaches above retrieve or reason over external knowledge as needed.

## Choosing an approach

- Use **vector or hybrid RAG** for document question-answering.
- Add **reranking** when search returns noisy results.
- Use **GraphRAG** when questions depend on relationships across facts or documents.
- Consider **KAG** for specialized knowledge tasks that need structured domain knowledge and reasoning.
- Use **CAG** when the knowledge set is small, stable, and can fit in the model’s context.
- Consider **agentic, adaptive, or corrective methods** when the system needs to decide how to search or recover from poor results.

**In short:** RAG retrieves context; knowledge graphs organize relationships; GraphRAG and KAG use graph-based knowledge; and CAG preloads context to avoid retrieving it for every question.
