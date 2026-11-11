import type { LessonSource } from '../types';
import { entityMapping } from './data/entity-mapping';
import { jpaFetching } from './data/jpa-fetching';
import { jpaPersistenceContext } from './data/jpa-n-plus-one';
import { migrations } from './data/migrations';
import { nosqlDatabases } from './data/nosql-databases';
import { scalingDatabases } from './data/scaling-databases';
import { sqlIndexes } from './data/sql-indexes';
import { transactionIsolationLocking } from './data/transaction-isolation-locking';
import { transactions } from './data/transactions';
import { apiStyles } from './apis/api-styles';
import { authMethods } from './apis/auth-methods';
import { realtimeData } from './apis/realtime-data';
import { webSecurity } from './apis/web-security';
import { webServersProxies } from './apis/web-servers-proxies';
import { integrationTestcontainers } from './testing/integration-testcontainers';
import { mockmvcSlices } from './testing/mockmvc-slices';
import { testStrategy } from './testing/test-strategy';
import { unitJunit } from './testing/unit-junit';
import { caching } from './production/caching';
import { ciCdPipelines } from './production/ci-cd-pipelines';
import { dockerDeploy } from './production/docker-deploy';
import { kafkaDelivery } from './production/kafka-delivery';
import { kubernetesBasics } from './production/kubernetes-basics';
import { messageBrokers } from './production/message-brokers';
import { messagingKafka } from './production/messaging-kafka';
import { observability } from './production/observability';
import { searchEngines } from './production/search-engines';
import { securityJwt } from './production/security-jwt';
import { architecturePatterns } from './architecture/architecture-patterns';
import { buildingForScale } from './architecture/building-for-scale';
import { mavenGradle } from './build/maven-gradle';
import { projectStructure } from './build/project-structure';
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
import { configProfiles } from './spring/config-profiles';
import { diIoc } from './spring/di-ioc';
import { restApi } from './spring/rest-api';
import { springTroubleshooting } from './spring/spring-troubleshooting';
import { validationErrors } from './spring/validation-errors';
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
  data: [
    sqlIndexes,
    entityMapping,
    jpaPersistenceContext,
    jpaFetching,
    transactions,
    transactionIsolationLocking,
    nosqlDatabases,
    scalingDatabases,
    migrations,
  ],
  apis: [apiStyles, authMethods, webServersProxies, webSecurity, realtimeData],
  testing: [unitJunit, mockmvcSlices, integrationTestcontainers, testStrategy],
  production: [
    securityJwt,
    caching,
    messagingKafka,
    kafkaDelivery,
    messageBrokers,
    searchEngines,
    observability,
    dockerDeploy,
    kubernetesBasics,
    ciCdPipelines,
  ],
  architecture: [architecturePatterns, buildingForScale],
  build: [mavenGradle, projectStructure],
  spring: [diIoc, restApi, validationErrors, configProfiles, springTroubleshooting],
};
