import type { Result } from '../api/useActivityView'

export function Results({ results }: { results: Result[] }) {
  return <section>
    <h2>搶答結果</h2>
    <table><thead><tr><th>題號</th><th>成功組別</th><th>答案</th></tr></thead>
      <tbody>{results.map(({ questionNo, groupName, answerText }) => <tr key={questionNo}>
        <td>{questionNo}</td><td>{groupName ?? '無作答'}</td><td>{answerText ?? '—'}</td>
      </tr>)}</tbody>
    </table>
  </section>
}
