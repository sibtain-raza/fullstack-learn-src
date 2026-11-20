import type { LessonSource } from '../../types';
import { requirementsDomain } from './requirements-domain';
import { goLayoutModules } from './go-layout-modules';
import { httpServerChi } from './http-server-chi';
import { configShutdownCi } from './config-shutdown-ci';
import { passwordHashing } from './password-hashing';
import { sessionsVsJwt } from './sessions-vs-jwt';
import { authMiddlewareRbac } from './auth-middleware-rbac';
import { oauthOidc } from './oauth-oidc';
import { schemaMigrations } from './schema-migrations';
import { pgxQueries } from './pgx-queries';
import { restValidationOpenapi } from './rest-validation-openapi';
import { paginationQueryPlans } from './pagination-query-plans';
import { searchIndex } from './search-index';
import { searchSync } from './search-sync';
import { redisCacheAside } from './redis-cache-aside';
import { cacheStampede } from './cache-stampede';
import { cartModel } from './cart-model';
import { transactionsOversell } from './transactions-oversell';
import { lockingIsolation } from './locking-isolation';
import { idempotentCheckout } from './idempotent-checkout';
import { moneyPsp } from './money-psp';
import { webhooksSignatures } from './webhooks-signatures';
import { orderSaga } from './order-saga';
import { outboxLesson } from './outbox';
import { kafkaBasics } from './kafka-basics';
import { consumersGroups } from './consumers-groups';
import { retriesDlq } from './retries-dlq';
import { queuesSqs } from './queues-sqs';
import { sseWebsocket } from './sse-websocket';
import { presignedUploads } from './presigned-uploads';
import { backgroundJobs } from './background-jobs';
import { rateLimiting } from './rate-limiting';
import { timeoutsBreakers } from './timeouts-breakers';
import { concurrencyGoroutines } from './concurrency-goroutines';
import { replicasSharding } from './replicas-sharding';
import { loadTestingPprof } from './load-testing-pprof';
import { grpcProtobuf } from './grpc-protobuf';
import { gatewayDiscovery } from './gateway-discovery';
import { contractTests } from './contract-tests';
import { multitenancy } from './multitenancy';
import { logsMetrics } from './logs-metrics';
import { tracingOtel } from './tracing-otel';
import { slosAlerts } from './slos-alerts';
import { containerImages } from './container-images';
import { kubernetesRollout } from './kubernetes-rollout';
import { cicdPipeline } from './cicd-pipeline';
import { terraformAws } from './terraform-aws';
import { featureFlagsRelease } from './feature-flags-release';
import { securityHardening } from './security-hardening';
import { incidentDrillReview } from './incident-drill-review';
import { internetDnsHttp } from './internet-dns-http';
import { gitWorkflow } from './git-workflow';
import { dddPatterns } from './ddd-patterns';
import { normalizationAcid } from './normalization-acid';
import { graphqlSoap } from './graphql-soap';
import { nosqlCap } from './nosql-cap';
import { eventSourcingCqrs } from './event-sourcing-cqrs';
import { rabbitmqAmqp } from './rabbitmq-amqp';
import { nginxReverseProxy } from './nginx-reverse-proxy';
import { mtlsServiceMesh } from './mtls-service-mesh';
import { serverlessLambda } from './serverless-lambda';

/** Marketplace path lessons by track id, in build order. Lessons are added phase by phase. */
export const marketLessons: Record<string, LessonSource[]> = {
  'mk-kickoff': [
    requirementsDomain,
    dddPatterns,
    goLayoutModules,
    internetDnsHttp,
    httpServerChi,
    gitWorkflow,
    configShutdownCi,
  ],
  'mk-identity': [passwordHashing, sessionsVsJwt, authMiddlewareRbac, oauthOidc],
  'mk-catalog': [
    normalizationAcid,
    schemaMigrations,
    pgxQueries,
    restValidationOpenapi,
    graphqlSoap,
    paginationQueryPlans,
  ],
  'mk-search': [searchIndex, searchSync, redisCacheAside, cacheStampede, nosqlCap],
  'mk-orders': [cartModel, transactionsOversell, lockingIsolation, idempotentCheckout],
  'mk-payments': [moneyPsp, webhooksSignatures, orderSaga, outboxLesson],
  'mk-events': [
    kafkaBasics,
    consumersGroups,
    retriesDlq,
    queuesSqs,
    rabbitmqAmqp,
    eventSourcingCqrs,
  ],
  'mk-realtime': [sseWebsocket, presignedUploads, backgroundJobs],
  'mk-scale': [
    rateLimiting,
    nginxReverseProxy,
    timeoutsBreakers,
    concurrencyGoroutines,
    replicasSharding,
    loadTestingPprof,
  ],
  'mk-services': [grpcProtobuf, gatewayDiscovery, mtlsServiceMesh, contractTests, multitenancy],
  'mk-observe': [logsMetrics, tracingOtel, slosAlerts],
  'mk-ship': [
    containerImages,
    kubernetesRollout,
    serverlessLambda,
    cicdPipeline,
    terraformAws,
    featureFlagsRelease,
    securityHardening,
    incidentDrillReview,
  ],
};
