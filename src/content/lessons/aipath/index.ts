import type { LessonSource } from '../../types';
import { pythonForEngineers } from './python-for-engineers';
import { numpyPandas } from './numpy-pandas';
import { calculusForLearning } from './calculus-for-learning';

/** AI path lessons by track id, in study order. Lessons are added track by track. */
export const aiPathLessons: Record<string, LessonSource[]> = {
  'aip-python': [pythonForEngineers, numpyPandas, calculusForLearning],
  'aip-ml': [],
  'aip-dl': [],
  'aip-adapt': [],
  'aip-apps': [],
  'aip-eval': [],
  'aip-serve': [],
  'aip-career': [],
};
