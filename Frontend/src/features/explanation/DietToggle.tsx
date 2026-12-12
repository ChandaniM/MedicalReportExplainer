import { DIET } from '../../constants/api';
import { MESSAGES } from '../../constants/messages';
import type { Diet } from '../../types/explanation';

const OPTIONS: { value: Diet; label: string }[] = [
  { value: DIET.VEGETARIAN, label: MESSAGES.DIET_VEGETARIAN },
  { value: DIET.NON_VEGETARIAN, label: MESSAGES.DIET_NON_VEGETARIAN },
];

interface DietToggleProps {
  value: Diet;
  onChange: (diet: Diet) => void;
}

/**
 * Two-option switch (native radio buttons) choosing which food list every card shows.
 * @returns The switch
 */
export function DietToggle({ value, onChange }: DietToggleProps) {
  return (
    <fieldset className="diet">
      <legend className="diet__label">{MESSAGES.DIET_LABEL}</legend>
      <div className="diet__options">
        {OPTIONS.map((option) => (
          <label key={option.value} className="diet__option">
            <input
              type="radio"
              name="diet"
              className="visually-hidden"
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
