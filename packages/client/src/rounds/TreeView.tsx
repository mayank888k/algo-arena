import { useMemo, useState } from "react";

import type { MoveResultMessage, TreePuzzle } from "@algo-arena/shared";

import { useRoundMove } from "./useRoundMove";
import {
  applyHeapInsert,
  applyHeapSwap,
  applyRotation,
  avlPlan,
  findNode,
  findParent,
  fromPublicTree,
  layoutTree,
  nextHeapSlot,
  withInsertedValue,
} from "../lib/tree";
import type { TreeNode } from "../lib/tree";
import { cn } from "../lib/format";

const VARIANT_LABEL: Record<TreePuzzle["variant"], string> = {
  bst: "Binary search tree",
  avl: "AVL tree",
  heap: "Min-heap",
};

export function TreeView({
  puzzle,
  onMove,
  disabled,
  hintsDisabled,
}: {
  puzzle: TreePuzzle;
  onMove: (move: unknown, onResult: (result: MoveResultMessage) => void) => void;
  disabled: boolean;
  hintsDisabled: boolean;
}) {
  const [tree, setTree] = useState<TreeNode | null>(() => fromPublicTree(puzzle.initialTree));
  const [inserted, setInserted] = useState(0);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { pending, submit } = useRoundMove(onMove);

  const nextValue = puzzle.values[inserted] ?? null;
  const layout = useMemo(() => layoutTree(tree), [tree]);
  const required = puzzle.variant === "avl" ? (avlPlan(tree)[0] ?? null) : null;
  const selected = selectedId ? findNode(tree, selectedId) : null;
  const selectedLayout = selectedId ? layout.byId.get(selectedId) : undefined;
  const requiredLayout = required ? layout.byId.get(required.pivotId) : undefined;
  const pendingLayout = pendingId ? layout.byId.get(pendingId) : undefined;
  const pendingParent = pendingId ? findParent(tree, pendingId) : null;
  const heapSlot = puzzle.variant === "heap" ? nextHeapSlot(tree) : null;
  const heapParent = heapSlot?.parentId ? findNode(tree, heapSlot.parentId) : null;

  const canInsert =
    !disabled && !pending && nextValue !== null && !(puzzle.variant === "avl" && required);

  function applyBstInsert(parentId: string | null, side: "left" | "right" | null) {
    if (nextValue === null || !canInsert) return;
    submit({ action: "insert", value: nextValue, parentId, side }, () => {
      const value = nextValue;
      setTree((current) => withInsertedValue(current, value, `t${value}`));
      setInserted((index) => index + 1);
      setSelectedId(null);
    });
  }

  function insertAvl() {
    if (nextValue === null || !canInsert) return;
    submit({ action: "insert", value: nextValue }, () => {
      const value = nextValue;
      setTree((current) => withInsertedValue(current, value, `t${value}`));
      setInserted((index) => index + 1);
    });
  }

  function rotate() {
    if (!required || disabled || pending) return;
    const step = required;
    submit({ action: "rotate", pivotId: step.pivotId, direction: step.direction }, () => {
      setTree((current) => applyRotation(current, step.pivotId, step.direction).tree);
    });
  }

  function insertHeap() {
    if (nextValue === null || !canInsert) return;
    const value = nextValue;
    submit({ action: "insert" }, () => {
      const result = applyHeapInsert(tree, value, inserted);
      setTree(result.tree);
      setPendingId(result.pendingId);
      setInserted((index) => index + 1);
    });
  }

  function bubbleHeap() {
    if (!pendingId || !pendingParent || disabled || pending) return;
    const nodeId = pendingId;
    const parentId = pendingParent.id;
    submit({ action: "swap", nodeId, parentId }, () => {
      const result = applyHeapSwap(tree, nodeId, parentId);
      setTree(result.tree);
      setPendingId(result.pendingId);
    });
  }

  const leftBlocked = selected?.left !== null && selected?.left !== undefined;
  const rightBlocked = selected?.right !== null && selected?.right !== undefined;

  return (
    <div className="round-body tree">
      <div className="round-instructions">
        <div className="round-instructions__main">
          <span className="badge badge--accent">{VARIANT_LABEL[puzzle.variant]}</span>
          <p>
            {hintsDisabled
              ? "Hint shield active — the structural rule is hidden. Use the invariants you know."
              : puzzle.instruction}
          </p>
        </div>
        <div className="round-instructions__trail">
          <span className="muted">Next value</span>
          <span className={cn("value-next", nextValue === null && "is-done")}>
            {nextValue ?? "complete"}
          </span>
        </div>
      </div>

      <div className="tree__values" aria-label="Insertion order">
        {puzzle.values.map((value, index) => (
          <span
            key={`${value}-${index}`}
            className={cn(
              "tree-value",
              index < inserted && "is-done",
              index === inserted && "is-next",
            )}
          >
            {value}
          </span>
        ))}
      </div>

      {required && requiredLayout ? (
        <div className="avl-callout">
          <span className="avl-callout__pulse" />
          <div>
            <strong>Rebalance required</strong>
            <p>
              Rotate <b>{required.direction}</b> at node <b>{requiredLayout.node.value}</b> before
              inserting again.
            </p>
          </div>
          <button
            className="button button--secondary button--sm"
            onClick={rotate}
            disabled={disabled || pending}
          >
            Rotate {required.direction}
          </button>
        </div>
      ) : null}

      {puzzle.variant === "heap" && pendingId && pendingLayout && pendingParent ? (
        <div className="heap-callout">
          <div>
            <strong>Heap violation</strong>
            <p>
              {pendingLayout.node.value} is smaller than its parent {pendingParent.value}. Bubble it
              up.
            </p>
          </div>
          <button
            className="button button--secondary button--sm"
            onClick={bubbleHeap}
            disabled={disabled || pending}
          >
            Swap upward
          </button>
        </div>
      ) : null}

      <div className="tree__stage">
        {tree ? (
          <svg
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            className={cn("tree__svg", pending && "is-pending")}
            role="img"
            aria-label={`${VARIANT_LABEL[puzzle.variant]} with ${inserted} values inserted`}
          >
            {layout.edges.map((edge) => (
              <line
                key={`${edge.parentId}-${edge.childId}`}
                x1={edge.x1}
                y1={edge.y1}
                x2={edge.x2}
                y2={edge.y2}
                className="tree__edge"
              />
            ))}
            {layout.nodes.map(({ node, x, y }) => {
              const isSelected = node.id === selectedId;
              const isUnbalanced = requiredLayout?.node.id === node.id;
              const isPending = pendingId === node.id;
              return (
                <g
                  key={node.id}
                  className={cn(
                    "tree__node",
                    isSelected && "is-selected",
                    isUnbalanced && "is-unbalanced",
                    isPending && "is-pending",
                    puzzle.variant === "heap" && "is-heap",
                  )}
                  transform={`translate(${x} ${y})`}
                  onClick={() => {
                    if (puzzle.variant === "bst" && !disabled) {
                      setSelectedId((current) => (current === node.id ? null : node.id));
                    }
                  }}
                  role={puzzle.variant === "bst" ? "button" : undefined}
                  tabIndex={puzzle.variant === "bst" && !disabled ? 0 : -1}
                  onKeyDown={(event) => {
                    if (puzzle.variant === "bst" && (event.key === "Enter" || event.key === " ")) {
                      event.preventDefault();
                      setSelectedId((current) => (current === node.id ? null : node.id));
                    }
                  }}
                >
                  <circle r={27} className="tree__disc" />
                  <text y={6} textAnchor="middle" className="tree__label">
                    {node.value}
                  </text>
                </g>
              );
            })}
          </svg>
        ) : (
          <div className="tree__empty">
            <span>∅</span>
            <strong>Empty tree</strong>
            <small>
              {puzzle.variant === "bst"
                ? "The first value becomes the root."
                : "Insert the first value to create the root."}
            </small>
          </div>
        )}

        {selectedLayout ? (
          <div className="tree__selection">
            <span>
              Parent <strong>{selectedLayout.node.value}</strong>
            </span>
            <button
              className="button button--ghost button--sm"
              onClick={() => applyBstInsert(selectedLayout.node.id, "left")}
              disabled={leftBlocked || disabled || pending}
            >
              Insert left
            </button>
            <button
              className="button button--ghost button--sm"
              onClick={() => applyBstInsert(selectedLayout.node.id, "right")}
              disabled={rightBlocked || disabled || pending}
            >
              Insert right
            </button>
            <button className="text-button" onClick={() => setSelectedId(null)}>
              Clear
            </button>
          </div>
        ) : null}
      </div>

      <div className="tree__actions">
        {puzzle.variant === "bst" ? (
          tree ? (
            <p className="round-note">
              {nextValue === null
                ? "All values inserted."
                : selected
                  ? leftBlocked && rightBlocked
                    ? `${selected.value} already has both children — pick another parent.`
                    : `Choose the ${leftBlocked ? "right" : rightBlocked ? "left" : "left or right"} side of ${selected.value}.`
                  : `Select the parent node for ${nextValue}, then choose a side.`}
            </p>
          ) : (
            <button
              className="button button--primary"
              onClick={() => applyBstInsert(null, null)}
              disabled={!canInsert}
            >
              Insert {nextValue ?? "—"} as root
            </button>
          )
        ) : null}

        {puzzle.variant === "avl" ? (
          <button
            className="button button--primary"
            onClick={insertAvl}
            disabled={!canInsert || nextValue === null}
          >
            {required ? "Rebalance first" : `Insert ${nextValue ?? "—"}`}
          </button>
        ) : null}

        {puzzle.variant === "heap" ? (
          <button
            className="button button--primary"
            onClick={insertHeap}
            disabled={!canInsert || nextValue === null || pendingId !== null}
          >
            {pendingId ? "Bubble up first" : `Place ${nextValue ?? "—"} at next slot`}
          </button>
        ) : null}
      </div>

      {puzzle.variant === "heap" && heapSlot && nextValue !== null && !pendingId ? (
        <p className="round-note">
          Next slot:{" "}
          {heapSlot.parentId ? `${heapSlot.side} child of ${heapParent?.value ?? "?"}` : "root"}.
          The heap only fills level by level.
        </p>
      ) : null}

      {puzzle.variant === "heap" && !nextValue && !pendingId ? (
        <p className="round-note is-success">Min-heap complete.</p>
      ) : null}

      {puzzle.variant === "avl" && nextValue === null && !required ? (
        <p className="round-note is-success">AVL tree complete and balanced.</p>
      ) : null}
    </div>
  );
}
