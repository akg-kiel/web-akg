import { DndContext, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy
} from '@dnd-kit/sortable';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';
import { useState } from 'react';
import type { RosterEntry } from '../../lib/portrait';
import { Button } from './shadcn/controls';

type Move = (from: number, to: number) => void;

function SortablePerson({
  person,
  index,
  total,
  move
}: {
  person: RosterEntry;
  index: number;
  total: number;
  move: Move;
}) {
  const { listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: person.key });

  return (
    <li
      ref={setNodeRef}
      data-dragging={isDragging || undefined}
      style={{ transform: transform ? `translateY(${transform.y}px)` : undefined, transition }}
      className={`relative flex flex-wrap items-center gap-2 py-2 motion-reduce:transition-none! ${isDragging ? 'z-10 rounded-md bg-[#eaf3f7] shadow-md' : 'bg-white'}`}
    >
      {/* Only the grip captures touch. The whole rest of the row scrolls normally. */}
      <span
        ref={setActivatorNodeRef}
        {...listeners}
        aria-hidden="true"
        data-drag-handle
        className="grid size-11 shrink-0 cursor-grab touch-none place-items-center rounded-md text-[#50616c] hover:bg-[#eaf3f7] active:cursor-grabbing"
      >
        <GripVertical className="size-5" />
      </span>
      <div className="min-w-0 flex-1 basis-32">
        <p className="font-semibold leading-snug">{person.name}</p>
        {person.hidden && <p className="text-sm text-[#99410f]">Ausgeblendet</p>}
      </div>
      <div className="ml-auto flex gap-1">
        {[-1, 1].map((step) => {
          const target = index + step;
          const Icon = step < 0 ? ArrowUp : ArrowDown;
          return (
            <Button
              key={step}
              variant="ghost"
              size="icon"
              aria-label={`${person.name} nach ${step < 0 ? 'oben' : 'unten'}`}
              aria-disabled={target < 0 || target >= total}
              onClick={(event) => {
                if (target < 0 || target >= total) return;
                const button = event.currentTarget;
                move(index, target);
                requestAnimationFrame(() => {
                  button.focus({ preventScroll: true });
                  button.closest('li')?.scrollIntoView({ block: 'nearest' });
                });
              }}
            >
              <Icon aria-hidden="true" />
            </Button>
          );
        })}
      </div>
    </li>
  );
}

export default function PortraitOrder({
  people,
  label,
  onChange
}: {
  people: RosterEntry[];
  label: string;
  onChange: (people: RosterEntry[]) => void;
}) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const [announcement, setAnnouncement] = useState('');
  const keys = people.map(({ key }) => key);

  function move(from: number, to: number) {
    if (from < 0 || to < 0 || from === to) return;
    onChange(arrayMove(people, from, to));
    setAnnouncement(`${people[from].name} auf Platz ${to + 1} von ${people.length}.`);
  }

  return (
    <>
      <p className="pb-3 text-sm text-[#50616c]">
        Ziehe eine Person am Griff oder verschiebe sie mit den Pfeilen.
      </p>
      <p role="status" className="sr-only">
        {announcement}
      </p>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={({ active, over }) => {
          if (over) move(keys.indexOf(String(active.id)), keys.indexOf(String(over.id)));
        }}
        accessibility={{
          // The arrow buttons and status above handle keyboard access and announcements.
          announcements: {
            onDragStart: () => undefined,
            onDragOver: () => undefined,
            onDragEnd: () => undefined,
            onDragCancel: () => undefined
          }
        }}
      >
        <SortableContext items={keys} strategy={verticalListSortingStrategy}>
          <ol
            role="list"
            aria-label={label}
            className="relative -mx-2 divide-y divide-[#deeaef] border-t border-[#deeaef] px-2 @min-[18rem]:min-h-36 @min-[18rem]:overflow-y-auto"
          >
            {people.map((person, index) => (
              <SortablePerson
                key={person.key}
                person={person}
                index={index}
                total={people.length}
                move={move}
              />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
    </>
  );
}
