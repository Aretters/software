import {parentPort} from 'node:worker_threads';import {clusterAnswers,type ClusterAnswer} from './clusters.ts';
parentPort!.on('message',(answers:ClusterAnswer[])=>parentPort!.postMessage(clusterAnswers(answers,true)));
