import type { Session } from '../types'
import fixtures from './demoWorkspaces.json'

const demoTime = Date.now()
const demoDay = new Date(demoTime).setHours(0,0,0,0)
export const ocrSamples: Session[] = fixtures.map(({asset,...row},i)=>({
  ...row, img:'./demo/'+asset, time:Math.min(demoTime,Math.max(demoDay+4-i,demoTime-(i+1)*300000)), precomputed:true
}))

const mdn = 'https://developer.mozilla.org/en-US/docs/Web/'
const http = mdn + 'HTTP/Reference/'
const react = 'https://react.dev/reference/react/'
const python = 'https://scikit-learn.org/stable/modules/'
const pg = 'https://www.postgresql.org/docs/current/'
const cookie = http + 'Headers/Set-Cookie'
const grid = mdn + 'CSS/CSS_grid_layout'
const effect = react + 'useEffect'
const plan = pg + 'using-explain.html'
const metrics = python + 'model_evaluation.html'

const examples: [number, string, string, string, string[]][] = [
  [0, 'Debug the login error', 'The login callback returns HTTP 401 after a page refresh. The session cookie is missing from the request.', 'Check the cookie path and SameSite setting in DevTools.', [http+'Status/401', cookie, mdn+'HTTP/Guides/Cookies']],
  [0, 'Train a spam classifier', 'Compared Naive Bayes predictions with the confusion matrix. False positives rose on short messages.', 'Review the decision threshold.', [python+'naive_bayes.html', metrics]],
  [0, 'Build the React search panel', 'The search field resets when a filter changes. The effect runs on every render.', 'Check the dependency array and move derived state into render.', [effect, react+'useState']],
  [0, 'Optimize a slow database query', 'The query plan shows a sequential scan on the events table.', 'Compare the plan after adding an index on created_at.', [plan, pg+'indexes.html']],
  [1, 'Prepare the hackathon demo', 'Outlined the recovery flow and selected a debugging example for the judges.', 'Rehearse the demo with the network disconnected.', ['https://vite.dev/guide/static-deploy', 'https://docs.github.com/en/repositories']],
  [1, 'Review session security', 'Mapped the authentication redirect and reviewed cookie scope.', 'Test the callback on a separate subdomain.', [cookie, http+'Headers/Location']],
  [1, 'Evaluate a ranking model', 'Precision improved on the validation set.', 'Compare recall for the two ranking models.', [metrics, python+'cross_validation.html']],
  [2, 'Refactor the React sidebar', 'Moved the navigation state into a shared component.', 'Check keyboard focus after the sidebar collapses.', [effect, react+'useRef']],
  [3, 'Investigate index selection', 'Collected plans for two filters on the same table.', 'Check the column order in the composite index.', [plan, pg+'indexes-multicolumn.html']],
  [4, 'Research responsive layouts', 'Tested narrow cards and long domain names.', 'Check grid wrapping at tablet widths.', [grid, mdn+'CSS/overflow-wrap']],
  [5, 'Compare machine learning models', 'Reviewed the validation split for a text classification experiment.', 'Compare scores on the same folds.', [python+'cross_validation.html', metrics]],
  [6, 'Design the project gallery', 'Tested a responsive grid on mobile.', 'Choose a minimum card size.', [grid]]
]

export const samples: Session[] = examples.map(([days,title,note,next,urls],i) => {
  const date = new Date()
  date.setDate(date.getDate()-days)
  if (days) date.setHours(17-i%6, 10+i, 0, 0)
  else date.setMinutes(Math.max(0,date.getMinutes()-i*12))
  return {title,note,next,urls,time:date.getTime()-i}
})
