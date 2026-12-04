import { demoReport, reportView } from './report.js';

reportView().show(demoReport, true);
if (location.hash === '#receipt') document.querySelector('#receipt').open = true;
