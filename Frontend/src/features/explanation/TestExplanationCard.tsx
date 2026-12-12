import { SourceList } from '../../components/SourceList';
import { MESSAGES } from '../../constants/messages';
import type { Diet, ExplainedTest } from '../../types/explanation';
import { StatusBadge } from './StatusBadge';

/**
 * A titled list, shown only when it has items.
 * @param props.title - Heading
 * @param props.items - Items to list
 * @param props.chips - Shows the items as small chips instead of bullets
 * @returns The list, or nothing when empty
 */
function TitledList({ title, items, chips = false }: { title: string; items: string[]; chips?: boolean }) {
  if (items.length === 0) return null;
  return (
    <div className="explained__block">
      <h4 className="explained__subtitle">{title}</h4>
      <ul className={chips ? 'chips' : 'bullets'}>
        {items.map((item) => (
          <li key={item} className={chips ? 'chip' : undefined}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Full explanation of one result that needs attention: what it is, what it means,
 * common reasons, foods for the chosen diet, foods to limit, and healthy habits.
 * @param props.test - The explained test
 * @param props.diet - Which food list to show
 * @returns The card
 */
export function TestExplanationCard({ test, diet }: { test: ExplainedTest; diet: Diet }) {
  const unit = test.unit ? ` ${test.unit}` : '';
  // Food and habits come from general knowledge, not the trusted source, so they are labelled.
  const hasGeneralAdvice = test.foodSuggestions[diet].length + test.foodSuggestions.limit.length + test.lifestyleTips.length > 0;
  // Some reports print the unit inside the range already ("4 - 10 thou/uL").
  const rangeText = test.range && test.unit && !test.range.includes(test.unit) ? `${test.range}${unit}` : test.range;
  return (
    <article className={test.urgent ? 'card explained explained--urgent' : 'card explained'}>
      <header className="explained__header">
        <h3 className="explained__name">{test.name}</h3>
        <span className="explained__badges">
          {test.urgent && <span className="badge badge--urgent">{MESSAGES.URGENT_BADGE}</span>}
          <StatusBadge status={test.status} sensitive={Boolean(test.sensitive)} />
        </span>
      </header>
      <dl className="explained__numbers">
        <div>
          <dt>{MESSAGES.YOUR_RESULT}</dt>
          <dd>{test.value}{unit}</dd>
        </div>
        {rangeText && (
          <div>
            <dt>{MESSAGES.NORMAL_RANGE}</dt>
            <dd>{rangeText}</dd>
          </div>
        )}
      </dl>

      {!test.hasTrustedSource && !test.sensitive && <p className="no-source">{MESSAGES.NO_TRUSTED_SOURCE}</p>}

      {test.whatItMeasures && (
        <div className="explained__block">
          <h4 className="explained__subtitle">{MESSAGES.WHAT_IT_MEASURES}</h4>
          <p>{test.whatItMeasures}</p>
        </div>
      )}
      {test.whatThisMeans && (
        <div className="explained__block">
          <h4 className="explained__subtitle">{test.sensitive ? MESSAGES.SENSITIVE_NOTE_TITLE : MESSAGES.WHAT_IT_MEANS}</h4>
          <p>{test.whatThisMeans}</p>
        </div>
      )}
      <TitledList title={MESSAGES.COMMON_REASONS} items={test.commonReasons} />
      <SourceList sources={test.sources} />

      {hasGeneralAdvice && (
        <div className="general">
          <p className="general__label">{MESSAGES.GENERAL_SUGGESTIONS}</p>
          <TitledList title={MESSAGES.FOODS_THAT_HELP} items={test.foodSuggestions[diet]} chips />
          <TitledList title={MESSAGES.FOODS_TO_LIMIT} items={test.foodSuggestions.limit} chips />
          <TitledList title={MESSAGES.HABITS} items={test.lifestyleTips} />
        </div>
      )}
    </article>
  );
}
