import type { Track } from './types';

/**
 * The Go path, in the style of the Tour of Go: short pages, each with a program you can change and run.
 * The pages are plain files in go-tour/ (one folder per track), built into lessons/go/index.ts by `npm run gen:tour`.
 */
export const goTrackMeta: Omit<Track, 'lessons' | 'path'>[] = [
  { id: 'go-basics', title: 'Basics', kicker: 'Part 1', description: 'Packages, functions, variables, types, constants and printing.', accent: 'amber', requires: [] },
  { id: 'go-flow', title: 'Flow control', kicker: 'Part 2', description: 'for, if, switch, defer and functions as values.', accent: 'teal', requires: ['go-basics'] },
  { id: 'go-types', title: 'More types', kicker: 'Part 3', description: 'Pointers, structs, arrays, slices and maps.', accent: 'blue', requires: ['go-flow'] },
  { id: 'go-methods', title: 'Methods and interfaces', kicker: 'Part 4', description: 'Methods, interfaces, type switches and embedding.', accent: 'violet', requires: ['go-types'] },
  { id: 'go-errors', title: 'Errors', kicker: 'Part 5', description: 'Errors as values, wrapping, Is and As, panic and recover.', accent: 'rose', requires: ['go-methods'] },
  { id: 'go-generics', title: 'Generics', kicker: 'Part 6', description: 'Type parameters, constraints and generic types.', accent: 'lime', requires: ['go-methods'] },
  { id: 'go-concurrency', title: 'Concurrency', kicker: 'Part 7', description: 'Goroutines, channels, select, mutexes, context and worker pools.', accent: 'sky', requires: ['go-errors'] },
  { id: 'go-std', title: 'Standard library', kicker: 'Part 8', description: 'Testing, JSON, HTTP, time, strconv, URLs and signatures.', accent: 'amber', requires: ['go-concurrency'] },
  { id: 'go-backend', title: 'Backend patterns', kicker: 'Part 9', description: 'Databases, middleware, shutdown, retries, breakers and profiling.', accent: 'teal', requires: ['go-std'] },
  { id: 'go-market', title: 'Go for the Marketplace', kicker: 'Part 10', description: 'gRPC, Kafka, the outbox, metrics, tracing, a gateway and object storage: the libraries the Marketplace uses.', accent: 'violet', requires: ['go-backend'] },
];
