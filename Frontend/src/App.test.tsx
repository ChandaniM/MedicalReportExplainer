import { render, screen } from '@testing-library/react';
import { App } from './App';

describe('App', () => {
  it('starts on the upload page with Upload as the current step', () => {
    render(<App />);
    const steps = screen.getByRole('list', { name: 'Progress' });
    expect(steps).toHaveTextContent('Upload');
    expect(steps).toHaveTextContent('Review');
    expect(steps).toHaveTextContent('Explanation');
    expect(screen.getByRole('listitem', { current: 'step' })).toHaveTextContent('Upload');
    expect(screen.getByLabelText(/choose your lab report/i)).toBeInTheDocument();
  });
});
