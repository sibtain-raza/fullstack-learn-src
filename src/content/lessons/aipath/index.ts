import type { LessonSource } from '../../types';
import { pythonForEngineers } from './python-for-engineers';
import { numpyPandas } from './numpy-pandas';
import { calculusForLearning } from './calculus-for-learning';
import { linearRegression } from './linear-regression';
import { probabilityLogistic } from './probability-logistic';
import { generalisationMetrics } from './generalisation-metrics';
import { treesClusteringPca } from './trees-clustering-pca';
import { mlProduction } from './ml-production';

/** AI path lessons by track id, in study order. Lessons are added track by track. */
export const aiPathLessons: Record<string, LessonSource[]> = {
  'aip-python': [pythonForEngineers, numpyPandas, calculusForLearning],
  'aip-ml': [linearRegression, probabilityLogistic, generalisationMetrics, treesClusteringPca, mlProduction],
  'aip-dl': [],
  'aip-adapt': [],
  'aip-apps': [],
  'aip-eval': [],
  'aip-serve': [],
  'aip-career': [],
};
