import type { LessonSource } from '../types';
import { sdInterviewMethod } from './design/sd-interview-method';
import { sdFundamentals } from './design/sd-fundamentals';
import { scalingLoadBalancing } from './design/scaling-load-balancing';
import { sdEdgeLayer } from './design/sd-edge-layer';
import { cachePatterns } from './design/cache-patterns';
import { asyncCommunication } from './design/async-communication';
import { consistency } from './design/consistency';
import { partitioningIdempotency } from './design/partitioning-idempotency';
import { resilience } from './design/resilience';
import { oodLruCache } from './design/ood-lru-cache';
import { oodSolid } from './design/ood-solid';
import { oodPatterns } from './design/ood-patterns';
import { oodWorkedDesigns } from './design/ood-worked-designs';
import { designNotificationSystem } from './design/design-notification-system';
import { contentionPatterns } from './design/contention-patterns';
import { distributedLocksCdc } from './design/distributed-locks-cdc';
import { blobStorageUploads } from './design/blob-storage-uploads';
import { machineCodingDrill } from './machinecoding/machine-coding-drill';
import { designTicketBooking } from './design/design-ticket-booking';
import { designInventoryQuickCommerce } from './design/design-inventory-quickcommerce';
import { designDistributedRateLimiter } from './design/design-distributed-rate-limiter';
import { designJobScheduler } from './design/design-job-scheduler';
import { designChatSystem } from './design/design-chat-system';
import { designPaymentsWallet } from './design/design-payments-wallet';
import { designQaPlatform } from './design/design-qa-platform';
import { mcSplitwise } from './machinecoding/mc-splitwise';
import { mcCacheEviction } from './machinecoding/mc-cache-eviction';
import { mcSlotBooking } from './machinecoding/mc-slot-booking';
import { mcRideBooking } from './machinecoding/mc-ride-booking';
import { mcFoodOrdering } from './machinecoding/mc-food-ordering';
import { mcPubsubQueue } from './machinecoding/mc-pubsub-queue';
import { mcTaskScheduler } from './machinecoding/mc-task-scheduler';
import { mcWalletBnpl } from './machinecoding/mc-wallet-bnpl';
import { mcSnakeLadder } from './machinecoding/mc-snake-ladder';
import { mcInmemoryFs } from './machinecoding/mc-inmemory-fs';
import { dddCqrs } from './architecture/ddd-cqrs';
import { multiTenancy } from './architecture/multi-tenancy';
import { apiEvolution } from './apis/api-evolution';
import { infrastructureAsCode } from './production/infrastructure-as-code';
import { incidentManagement } from './production/incident-management';
import { designUrlShortener } from './design/design-url-shortener';
import { designPastebin } from './design/design-pastebin';
import { designTwitterTimeline } from './design/design-twitter-timeline';
import { designWebCrawler } from './design/design-web-crawler';
import { designMint } from './design/design-mint';
import { designSocialGraph } from './design/design-social-graph';
import { designQueryCache } from './design/design-query-cache';
import { designSalesRank } from './design/design-sales-rank';
import { designScaleAws } from './design/design-scale-aws';
import { llmBasicsRag } from './ai/llm-basics-rag';
import { llmApiSpring } from './ai/llm-api-spring';
import { aiAssistedCoding } from './ai/ai-assisted-coding';
import { agentsMcp } from './ai/agents-mcp';
import { awsS3 } from './aws/aws-s3';
import { awsIam } from './aws/aws-iam';
import { awsLambdaApiGateway } from './aws/aws-lambda-api-gateway';
import { awsSqsDlq } from './aws/aws-sqs-dlq';
import { awsSnsFanout } from './aws/aws-sns-fanout';
import { awsDynamodb } from './aws/aws-dynamodb';
import { awsSecretsConfig } from './aws/aws-secrets-config';
import { awsElasticacheRedis } from './aws/aws-elasticache-redis';
import { awsMskKafka } from './aws/aws-msk-kafka';
import { awsCloudwatch } from './aws/aws-cloudwatch';
import { awsGrafana } from './aws/aws-grafana';
import { awsCognitoAuth } from './aws/aws-cognito-auth';
import { awsCognitoSpring } from './aws/aws-cognito-spring';
import { connectionPools } from './data/connection-pools';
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
import { springBackgroundJobs } from './spring/spring-background-jobs';
import { springHttpClients } from './spring/spring-http-clients';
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
    connectionPools,
    nosqlDatabases,
    scalingDatabases,
    migrations,
  ],
  apis: [apiStyles, authMethods, webServersProxies, webSecurity, realtimeData, apiEvolution],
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
    infrastructureAsCode,
    incidentManagement,
  ],
  architecture: [architecturePatterns, buildingForScale, dddCqrs, multiTenancy],
  ai: [llmBasicsRag, llmApiSpring, aiAssistedCoding, agentsMcp],
  aws: [
    awsS3,
    awsIam,
    awsSqsDlq,
    awsSnsFanout,
    awsDynamodb,
    awsSecretsConfig,
    awsLambdaApiGateway,
    awsCognitoAuth,
    awsCognitoSpring,
    awsElasticacheRedis,
    awsMskKafka,
    awsCloudwatch,
    awsGrafana,
  ],
  design: [
    sdInterviewMethod,
    sdFundamentals,
    scalingLoadBalancing,
    sdEdgeLayer,
    cachePatterns,
    asyncCommunication,
    consistency,
    partitioningIdempotency,
    resilience,
    contentionPatterns,
    distributedLocksCdc,
    blobStorageUploads,
    oodLruCache,
    oodSolid,
    oodPatterns,
    oodWorkedDesigns,
    designUrlShortener,
    designPastebin,
    designTwitterTimeline,
    designWebCrawler,
    designMint,
    designSocialGraph,
    designQueryCache,
    designSalesRank,
    designScaleAws,
    designNotificationSystem,
    designTicketBooking,
    designInventoryQuickCommerce,
    designDistributedRateLimiter,
    designJobScheduler,
    designChatSystem,
    designPaymentsWallet,
    designQaPlatform,
  ],
  machinecoding: [
    machineCodingDrill,
    mcSplitwise,
    mcCacheEviction,
    mcSlotBooking,
    mcRideBooking,
    mcFoodOrdering,
    mcPubsubQueue,
    mcTaskScheduler,
    mcWalletBnpl,
    mcSnakeLadder,
    mcInmemoryFs,
  ],
  build: [mavenGradle, projectStructure],
  spring: [
    diIoc,
    restApi,
    validationErrors,
    configProfiles,
    springHttpClients,
    springBackgroundJobs,
    springTroubleshooting,
  ],
};
