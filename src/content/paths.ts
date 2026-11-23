import type { PathId } from './types';

export interface PathInfo {
  id: PathId;
  label: string;
  /** Header title and subtitle. */
  title: string;
  subtitle: string;
  mark: string;
  eyebrow: string;
  headline: string;
  lede: string;
  searchHint: string;
  /** Browser tab title, footer line and Projects page intro. */
  pageTitle: string;
  footer: string;
  projectsIntro: string;
}

export const PATHS: Record<PathId, PathInfo> = {
  backend: {
    id: 'backend',
    label: 'Backend',
    title: 'JVM Path',
    subtitle: 'java → backend → systems',
    mark: 'J',
    eyebrow: 'The backend curriculum',
    headline: 'Learn Java. Then learn what it takes to run it.',
    lede: "A working engineer's path through the language, Spring Boot, SQL and JPA, testing, security, messaging and the system-design decisions behind every production backend. Read a lesson, pass the quiz, then build the capstone.",
    searchHint: 'lessons',
    pageTitle: 'JVM Path — Java & backend engineering',
    footer: 'a curriculum for Java and the backend systems around it.',
    projectsIntro:
      'Four projects that grow into one service: a task API, then a URL shortener with real data, then a production-ready version, then a deployed one. Each step lists the lessons to read and a “done when” check, so you know when to move on.',
  },
  frontend: {
    id: 'frontend',
    label: 'Frontend',
    title: 'Frontend Path',
    subtitle: 'web → react → ai era',
    mark: 'F',
    eyebrow: 'The frontend curriculum',
    headline: 'Learn the web platform. Then learn to direct the tools that write it.',
    lede: 'A path for developers who can already build a page: JavaScript and TypeScript in depth, accessible CSS, React and Next.js, performance, testing, security and frontend system design, plus the habits that keep AI-generated code honest.',
    searchHint: 'lessons',
    pageTitle: 'Frontend Path — web, React and the AI era',
    footer: 'a curriculum for the web platform, React and the tools that write code now.',
    projectsIntro:
      'Three capstones that prove the path: a product built with Next.js, a measured performance and accessibility case study, and an AI feature with evals. Each step lists the lessons to read and a “done when” check, and each ends in a write-up you can show.',
  },
  ai: {
    id: 'ai',
    label: 'AI',
    title: 'AI Path',
    subtitle: 'maths → models → llm apps',
    mark: 'A',
    eyebrow: 'The AI curriculum',
    headline: 'Learn how models work. Then learn to build, measure and run them.',
    lede: 'An end-to-end path for software engineers: Python and the maths you need, classical machine learning, deep learning and transformers built from scratch, adapting open models, building LLM applications, evaluating and securing them, and serving them in production.',
    searchHint: 'lessons',
    pageTitle: 'AI Path — models, LLM applications and evaluation',
    footer: 'a curriculum for machine learning, LLM applications and the evaluation that keeps them honest.',
    projectsIntro:
      'Six capstones that avoid the overdone PDF chatbot, in the order you meet them: a small post-training ablation, repairing a broken RAG with a measured eval, text-to-SQL with a golden set, attacking and hardening an agent, shipping a task agent with an eval harness, and comparing a self-hosted model with a hosted API. Each step lists the lessons to read and a “done when” check.',
  },
  market: {
    id: 'market',
    label: 'Marketplace',
    title: 'Marketplace Path',
    subtitle: 'one project → whole backend',
    mark: 'M',
    eyebrow: 'The project-driven backend course',
    headline: 'Build one real marketplace backend in Go. Learn every backend topic when the project needs it.',
    lede: 'A single multi-seller marketplace, grown phase by phase: identity, catalog, search and cache, orders that never oversell, payments, events, realtime and files, scale and resilience, service splitting, observability and a zero-downtime release to AWS. Each phase ends in a working, tagged milestone.',
    searchHint: 'lessons',
    pageTitle: 'Marketplace Path — build a Go backend end to end',
    footer: 'a backend curriculum built around one project, written in Go.',
    projectsIntro:
      'One capstone, the marketplace itself, split into phases. Each step lists the lessons to read first and a “done when” check, and every phase leaves you with a milestone that runs and passes its tests.',
  },
  go: {
    id: 'go',
    label: 'Go',
    title: 'Go Path',
    subtitle: 'syntax → concurrency → production',
    mark: 'G',
    eyebrow: 'The Go language course',
    headline: 'A tour of Go: short pages, run the code, learn only what the Marketplace needs.',
    lede: 'Written in the style of the Tour of Go for someone who knows JavaScript. Each page is a few sentences and a program you can change and run: syntax, types, errors, interfaces, concurrency, the standard library and the backend patterns used in the Marketplace path.',
    searchHint: 'lessons',
    pageTitle: 'Go Path — from first program to production Go',
    footer: 'a Go course for JavaScript developers, built to prepare you for the Marketplace path.',
    projectsIntro: 'The capstone for this path is the Marketplace itself.',
  },
};

export const PATH_IDS = Object.keys(PATHS) as PathId[];
