import { useGame } from "../state/GameContext";
import { SparkIcon } from "./Icons";

export function LiveFeed() {
  const { feed } = useGame();
  const items = [...feed].reverse().slice(0, 6);

  return (
    <section className="panel feed">
      <header className="panel__head">
        <span className="panel__title">
          <SparkIcon size={16} /> Live feed
        </span>
      </header>
      {items.length === 0 ? (
        <p className="feed__empty">Question results and score swings appear here.</p>
      ) : (
        <ul className="feed__list">
          {items.map((item) => (
            <li key={item.id} className={`feed__item feed__item--${item.tone}`}>
              <span className="feed__dot" />
              <span>{item.text}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
