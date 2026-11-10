import type { LessonSource } from '../types';
import { collectionsGenerics } from './java/collections-generics';
import { concurrency } from './java/concurrency';
import { concurrencyExecutors } from './java/concurrency-executors';
import { debuggingJava } from './java/debugging-java';
import { exceptionsResources } from './java/exceptions-resources';
import { javaTime } from './java/java-time';
import { jvmMemoryGc } from './java/jvm-memory-gc';
import { jvmToolchain } from './java/jvm-toolchain';
import { oopInterfaces } from './java/oop-interfaces';
import { streamsLambdas } from './java/streams-lambdas';
import { typesControlFlow } from './java/types-control-flow';
import { firstSpringApp } from './start/first-spring-app';
import { frontendToBackend } from './start/frontend-to-backend';
import { httpWeb } from './start/http-web';
import { internetDnsHosting } from './start/internet-dns-hosting';
import { terminalGit } from './start/terminal-git';

/**
 * Tracks written in the one-file-per-lesson layout, in study order.
 * A track listed here replaces its older definition completely.
 */
export const migratedTracks: Record<string, LessonSource[]> = {
  start: [frontendToBackend, httpWeb, internetDnsHosting, terminalGit, firstSpringApp],
  java: [
    jvmToolchain,
    typesControlFlow,
    oopInterfaces,
    collectionsGenerics,
    exceptionsResources,
    debuggingJava,
    streamsLambdas,
    javaTime,
    concurrency,
    concurrencyExecutors,
    jvmMemoryGc,
  ],
};
