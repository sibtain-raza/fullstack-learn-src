import type { Track } from './types';

/** Track details. The lessons of each track live in lessons/<track>/ and are assembled in lessons/index.ts. */
export const trackMeta: Omit<Track, 'lessons' | 'path'>[] = [
  {
    "id": "start",
    "title": "Start here",
    "kicker": "Before track 01",
    "description": "The bridge from frontend to backend: what transfers, how a request reaches code, the terminal and Git, and a first Spring Boot endpoint. Begin here if you know some JavaScript or Java and nothing about servers.",
    "accent": "sky",
    "requires": []
  },
  {
    "id": "java",
    "title": "Java foundations",
    "kicker": "Track 01",
    "description": "The language, the runtime and the habits that make Java code readable. Start here even if you have written scripts in other languages.",
    "accent": "amber",
    "requires": []
  },
  {
    "id": "build",
    "title": "Build tools & project layout",
    "kicker": "Track 02",
    "description": "Real Java projects are assembled, not typed file by file. Learn the build lifecycle and how to lay out a codebase that survives its second year.",
    "accent": "violet",
    "requires": [
      "java"
    ]
  },
  {
    "id": "spring",
    "title": "Spring Boot",
    "kicker": "Track 03",
    "description": "The default Java backend framework. Dependency injection, REST APIs, validation and configuration — taught through the parts you will actually debug.",
    "accent": "lime",
    "requires": [
      "java",
      "build"
    ]
  },
  {
    "id": "data",
    "title": "Data & persistence",
    "kicker": "Track 04",
    "description": "SQL, JPA, transactions and schema migrations. Most backend bugs and nearly all slow endpoints live here.",
    "accent": "blue",
    "requires": [
      "java",
      "spring"
    ]
  },
  {
    "id": "apis",
    "title": "APIs & web security",
    "kicker": "Track 05",
    "description": "The wire between systems: API styles, how users and services prove who they are, web servers and proxies, browser and transport security, and real-time delivery.",
    "accent": "sky",
    "requires": [
      "spring"
    ]
  },
  {
    "id": "testing",
    "title": "Testing",
    "kicker": "Track 06",
    "description": "Tests are how you change code without fear. The pyramid, fakes over mocks, real databases in containers, and a CI loop that stays fast.",
    "accent": "rose",
    "requires": [
      "java",
      "spring"
    ]
  },
  {
    "id": "production",
    "title": "Production backend",
    "kicker": "Track 07",
    "description": "Security, caching, messaging, observability and deployment. The systems that turn a working service into one you can operate.",
    "accent": "teal",
    "requires": [
      "spring",
      "data"
    ]
  },
  {
    "id": "architecture",
    "title": "Architecture & resilience",
    "kicker": "Track 08",
    "description": "How to divide a system into deployable pieces, and how to keep it useful when parts of it fail or traffic spikes.",
    "accent": "violet",
    "requires": [
      "production"
    ]
  },
  {
    "id": "design",
    "title": "System design",
    "kicker": "Track 09",
    "description": "How systems behave at scale: load balancing, consistency, partitioning, idempotency and failure. The thinking behind the interview and the on-call page.",
    "accent": "amber",
    "requires": [
      "production"
    ]
  },
  {
    "id": "ai",
    "title": "AI for backend engineers",
    "kicker": "Track 10",
    "description": "What language models are and are not, how to call them from a service safely, how to use AI tools without losing your engineering judgement, and how agents and MCP fit in.",
    "accent": "rose",
    "requires": [
      "spring"
    ]
  },
  {
    "id": "aws",
    "title": "AWS hands-on",
    "kicker": "Track 11 · needs Docker",
    "description": "S3, IAM, queues and topics, DynamoDB, secrets, Lambda, Cognito, Redis, Kafka and monitoring, practised against a local AWS emulator (Floci) so you can break things for free. The labs use the real AWS SDK, so the code carries over to a real account.",
    "accent": "teal",
    "requires": [
      "spring"
    ]
  }
  ,{
    "id": "machinecoding",
    "title": "Machine coding & LLD practice",
    "kicker": "Track 12",
    "description": "The runnable-code round used by Indian product companies: a reusable skeleton, then the problems reported most often (Splitwise, caches, booking, ride sharing, schedulers, wallets), each with the seam an interviewer will test and the extension they will ask for.",
    "accent": "rose",
    "requires": [
      "java",
      "spring"
    ]
  }
];
