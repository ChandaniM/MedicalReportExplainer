import { StatusBadge } from '@/components/StatusBadge';
import type { TestPanel } from '@/types/report';

const HEADER_CLASS = 'px-4 py-2 font-semibold';
const CELL_CLASS = 'px-4 py-3';
const NO_RANGE_LABEL = 'Not printed';

/**
 * Table of one panel's tests. On phones the normal range moves under the result, so
 * the status always stays on screen without sideways scrolling.
 * @param props.panel - The panel to show
 * @returns The panel section
 */
export function PanelTable({ panel }: { panel: TestPanel }) {
  return (
    <section>
      <h3 className="mb-2 text-lg font-semibold">{panel.name}</h3>
      <div className="overflow-hidden rounded-lg border border-line bg-surface">
        <table className="w-full text-left sm:table-fixed">
          <thead className="bg-surface-muted text-sm">
            <tr>
              <th scope="col" className={HEADER_CLASS}>Test</th>
              <th scope="col" className={HEADER_CLASS}>Your result</th>
              <th scope="col" className={`hidden sm:table-cell ${HEADER_CLASS}`}>Normal range</th>
              <th scope="col" className={HEADER_CLASS}>Status</th>
            </tr>
          </thead>
          <tbody>
            {panel.tests.map((test) => {
              const range = test.referenceRange || NO_RANGE_LABEL;
              return (
                <tr key={test.id} className="border-t border-line">
                  <th scope="row" className={`${CELL_CLASS} font-medium`}>{test.name}</th>
                  <td className={CELL_CLASS}>
                    {test.value} {test.unit}
                    <span className="block text-sm text-ink-muted sm:hidden">Normal: {range}</span>
                  </td>
                  <td className={`hidden sm:table-cell ${CELL_CLASS} text-ink-muted`}>{range}</td>
                  <td className={CELL_CLASS}>
                    <StatusBadge status={test.status} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
