import type { LessonSource } from '../../types';
import { pythonForEngineers } from './python-for-engineers';
import { pythonServices } from './python-services';
import { numpyPandas } from './numpy-pandas';
import { calculusForLearning } from './calculus-for-learning';
import { linearRegression } from './linear-regression';
import { probabilityLogistic } from './probability-logistic';
import { generalisationMetrics } from './generalisation-metrics';
import { treesClusteringPca } from './trees-clustering-pca';
import { mlProduction } from './ml-production';
import { backprop } from './backprop';
import { pytorchFundamentals } from './pytorch-fundamentals';
import { trainingWorks } from './training-works';
import { tokenisation } from './tokenisation';
import { attentionTransformer } from './attention-transformer';
import { smallGpt } from './small-gpt';
import { modernArchitecture } from './modern-architecture';
import { hfEcosystem } from './hf-ecosystem';
import { sftLora } from './sft-lora';
import { preferenceTuning } from './preference-tuning';
import { rlReasoning } from './rl-reasoning';
import { scalingDistributed } from './scaling-distributed';
import { modelApis } from './model-apis';
import { contextEngineering } from './context-engineering';
import { embeddingsRag } from './embeddings-rag';
import { vectorSearch } from './vector-search';
import { multimodalDocs } from './multimodal-docs';
import { dataPipelines } from './data-pipelines';
import { betterRetrieval } from './better-retrieval';
import { toolsMcp } from './tools-mcp';
import { workflowsAgents } from './workflows-agents';
import { multiAgentCost } from './multi-agent-cost';
import { durableAgents } from './durable-agents';
import { caseStudies } from './case-studies';
import { errorAnalysisEvals } from './error-analysis-evals';
import { llmAsJudge } from './llm-as-judge';
import { evaluatingRag } from './evaluating-rag';
import { evalsInCi } from './evals-in-ci';
import { evalStatistics } from './eval-statistics';
import { agentEvals } from './agent-evals';
import { benchmarkLiteracy } from './benchmark-literacy';
import { llmSecurity } from './llm-security';
import { inferenceArithmetic } from './inference-arithmetic';
import { servingOpenModels } from './serving-open-models';
import { deployModels } from './deploy-models';
import { observabilityTracing } from './observability-tracing';
import { costLatencyControl } from './cost-latency-control';
import { mlopsCore } from './mlops-core';
import { llmopsSystemDesign } from './llmops-system-design';
import { readingPapers } from './reading-papers';
import { aiSystemDesignPractice } from './ai-system-design-practice';
import { portfolioReadme } from './portfolio-readme';
import { dataForLlms } from './data-for-llms';
import { agentMemoryEvals } from './agent-memory-evals';
import { embeddingFinetuning } from './embedding-finetuning';
import { recsysRankingClassical } from './recsys-ranking-classical';
import { deployingMlService } from './deploying-ml-service';
import { multimodalApps } from './multimodal-apps';
import { cnnVision } from './cnn-vision';
import { responsibleAi } from './responsible-ai';

/** AI path lessons by track id, in study order. Lessons are added track by track. */
export const aiPathLessons: Record<string, LessonSource[]> = {
  'aip-python': [pythonForEngineers, pythonServices, numpyPandas, calculusForLearning],
  'aip-ml': [linearRegression, probabilityLogistic, generalisationMetrics, treesClusteringPca, recsysRankingClassical, mlProduction],
  'aip-dl': [backprop, pytorchFundamentals, trainingWorks, cnnVision, tokenisation, attentionTransformer, smallGpt, modernArchitecture],
  'aip-adapt': [hfEcosystem, dataForLlms, sftLora, preferenceTuning, rlReasoning, embeddingFinetuning, scalingDistributed],
  'aip-apps': [modelApis, contextEngineering, embeddingsRag, vectorSearch, betterRetrieval, multimodalDocs, multimodalApps, dataPipelines, toolsMcp, workflowsAgents, durableAgents, multiAgentCost, agentMemoryEvals, caseStudies],
  'aip-eval': [errorAnalysisEvals, llmAsJudge, evaluatingRag, evalsInCi, evalStatistics, agentEvals, benchmarkLiteracy, llmSecurity, responsibleAi],
  'aip-serve': [inferenceArithmetic, servingOpenModels, deployModels, deployingMlService, observabilityTracing, costLatencyControl, mlopsCore, llmopsSystemDesign],
  'aip-career': [readingPapers, aiSystemDesignPractice, portfolioReadme],
};
