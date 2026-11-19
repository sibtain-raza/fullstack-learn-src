import type { Track } from './types';

/** The AI path, in study order. Lessons live in lessons/aipath/ and are listed in lessons/aipath/index.ts. */
export const aiTrackMeta: Omit<Track, 'lessons' | 'path'>[] = [
  {
    id: 'aip-python',
    title: 'Python & data toolkit',
    kicker: 'AI 01',
    description:
      'Python for engineers who already code, Python services with FastAPI and Docker, NumPy and pandas, and the first two pieces of maths: vectors and matrices as arrays, and derivatives as the slope that training follows.',
    accent: 'amber',
    requires: [],
  },
  {
    id: 'aip-ml',
    title: 'Classical ML & evaluation',
    kicker: 'AI 02',
    description:
      'Regression, classification, trees and clustering with the maths taught beside them (least squares, maximum likelihood, cross-entropy, SVD), recommenders, ranking and forecasting baselines, and the discipline that decides whether a model is any good: splits, leakage, metrics and production skew.',
    accent: 'teal',
    requires: ['aip-python'],
  },
  {
    id: 'aip-dl',
    title: 'Deep learning & transformers',
    kicker: 'AI 03',
    description:
      'Backpropagation by hand, PyTorch, what makes training work, convolutional networks and vision transformers, tokenisation, attention, and a small GPT built and pretrained from scratch, then the modern details (RoPE, grouped-query attention, KV cache, mixture of experts).',
    accent: 'violet',
    requires: ['aip-ml'],
  },
  {
    id: 'aip-adapt',
    title: 'Adapting open models',
    kicker: 'AI 04',
    description:
      'The open-model ecosystem and Hugging Face libraries, building and cleaning training data, supervised fine-tuning with LoRA and QLoRA, preference tuning with DPO, reinforcement learning for reasoning, fine-tuning embedding models and rerankers, and what scaling laws and distributed training mean in practice.',
    accent: 'rose',
    requires: ['aip-dl'],
  },
  {
    id: 'aip-apps',
    title: 'Building LLM applications',
    kicker: 'AI 05',
    description:
      'Model APIs, context engineering, embeddings and RAG, vector search internals, better retrieval, documents and multimodal inputs (images, PDFs, speech), data pipelines, tools and MCP, workflows before agents, long-running agents, multi-agent cost, agent memory, and what published production case studies teach. Can be taken earlier if you want to ship first.',
    accent: 'sky',
    requires: ['aip-python'],
  },
  {
    id: 'aip-eval',
    title: 'Evaluating & securing',
    kicker: 'AI 06',
    description:
      'Error analysis and eval sets, LLM-as-judge and its biases, evaluating retrieval and generation separately, evals in CI, statistics for telling gains from noise, evaluating agents, reading benchmarks critically, the security of LLM applications (prompt injection and the lethal trifecta), and responsible AI: fairness testing, privacy and governance.',
    accent: 'lime',
    requires: ['aip-apps'],
  },
  {
    id: 'aip-serve',
    title: 'Serving & operating',
    kicker: 'AI 07',
    description:
      'Inference arithmetic, serving open models with continuous batching and PagedAttention, deploying model workloads on GPUs and Kubernetes, building a model service with FastAPI and containers, tracing and observability, cost and latency control, MLOps basics, and designing an LLM platform.',
    accent: 'blue',
    requires: ['aip-apps'],
  },
  {
    id: 'aip-career',
    title: 'Papers, system design & portfolio',
    kicker: 'AI 08',
    description:
      'Reading papers with an explainer beside them, AI and ML system design practice, and a portfolio built around evaluation, deployment and an honest write-up instead of a bare chatbot.',
    accent: 'amber',
    requires: ['aip-eval'],
  },
];
