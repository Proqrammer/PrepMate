import { Glossary } from '@/sections/Glossary/Glossary';

/** Glossary tab. */
export function GlossaryTab({ topics }) {
  return (
    <div data-swap-area="notes-text">
      <Glossary topics={topics} />
    </div>
  );
}
