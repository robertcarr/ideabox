/** The quiet version label in the top bar, so it is clear which build is running. */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import App from './App';
import { build, buildLabel } from './config/build';

describe('build info', () => {
  it('shows the version and build in the top bar', async () => {
    render(<App />);
    const label = await screen.findByLabelText(`Version ${build.version}, build ${build.id}`);
    expect(label).toHaveTextContent(buildLabel);
    expect(buildLabel).toBe(`v${build.version} · ${build.id}`);
  });
});
