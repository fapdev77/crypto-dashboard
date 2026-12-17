import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { ErrorBoundary } from '../ErrorBoundary';

const BombComponent = ({ shouldThrow, message = 'Explosion error in test component' }: { shouldThrow: boolean; message?: string }) => {
  if (shouldThrow) {
    throw new Error(message);
  }
  return <div>Component Loaded Safely</div>;
};

describe('ErrorBoundary', () => {
  it('renders children when no error occurs', () => {
    render(
      <ErrorBoundary>
        <BombComponent shouldThrow={false} />
      </ErrorBoundary>
    );

    expect(screen.getByText('Component Loaded Safely')).toBeDefined();
  });

  it('catches render error and displays recovery fallback', () => {
    const originalConsoleError = console.error;
    console.error = vi.fn();

    render(
      <ErrorBoundary fallbackTitle="Custom Module Failure" isolateScope="Trade History">
        <BombComponent shouldThrow={true} />
      </ErrorBoundary>
    );

    expect(screen.getByText('Custom Module Failure')).toBeDefined();
    expect(screen.getByText(/Explosion error in test component/)).toBeDefined();
    expect(screen.getByText(/Retry Module/)).toBeDefined();

    console.error = originalConsoleError;
  });

  it('reloads page on Retry Module when caught error is a failed dynamic import', () => {
    const originalConsoleError = console.error;
    console.error = vi.fn();
    const reloadSpy = vi.fn();
    const originalLocation = window.location;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...originalLocation, reload: reloadSpy },
    });

    render(
      <ErrorBoundary isolateScope="Hedge Performance">
        <BombComponent
          shouldThrow={true}
          message="Failed to fetch dynamically imported module: https://example.com/HedgePerformance.tsx"
        />
      </ErrorBoundary>
    );

    fireEvent.click(screen.getByRole('button', { name: /Retry Module/i }));
    expect(reloadSpy).toHaveBeenCalledTimes(1);

    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
    console.error = originalConsoleError;
  });
});

