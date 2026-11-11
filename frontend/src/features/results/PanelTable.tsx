import { StatusBadge } from '@/components/StatusBadge';
import { ATTENTION_STATUSES } from '@/constants/status';
import type { TestPanel } from '@/types/report';

const HEADER_CLASS = 'pb-2 text-left text-xs font-normal tracking-wide text-ink-muted';
const CELL_CLASS = 'py-3.5 pr-4 align-top';
const NO_RANGE_LABEL = 'Not printed';

/**
 * Table of one panel's tests. On phones the normal range moves under the result, so
 * the status always stays on screen without sideways scrolling. Values that need
 * attention are set in bold so the eye finds them first.
 * @param props.panel - The panel to show
 * @returns The panel table
 */
export function PanelTable({ panel }: { panel: TestPanel }) {
  return (
    <table className="w-full sm:table-fixed">
      <caption className="pb-3 text-left font-serif text-xl">{panel.name}</caption>
      <thead className="border-b border-line">
        <tr>
          <th scope="col" className={`${HEADER_CLASS} sm:w-[34%]`}>Test</th>
          <th scope="col" className={HEADER_CLASS}>Your result</th>
          <th scope="col" className={`hidden sm:table-cell ${HEADER_CLASS}`}>Normal range</th>
          <th scope="col" className={`${HEADER_CLASS} text-right sm:text-left`}>Status</th>
        </tr>
      </thead>
      <tbody>
        {panel.tests.map((test) => {
          const range = test.referenceRange || NO_RANGE_LABEL;
          const needsAttention = ATTENTION_STATUSES.includes(test.status);
          return (
            <tr key={test.id} className="border-b border-line last:border-b-0">
              <th scope="row" className={`${CELL_CLASS} text-left font-normal`}>{test.name}</th>
              <td className={`${CELL_CLASS} tabular-nums`}>
                <span className={needsAttention ? 'font-semibold' : ''}>{test.value}</span>{' '}
                <span className="text-sm text-ink-muted">{test.unit}</span>
                <span className="block text-sm text-ink-muted sm:hidden">Normal: {range}</span>
              </td>
              <td className={`hidden sm:table-cell ${CELL_CLASS} text-ink-muted tabular-nums`}>{range}</td>
              <td className={`${CELL_CLASS} pr-0 text-right sm:text-left`}>
                <StatusBadge status={test.status} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
