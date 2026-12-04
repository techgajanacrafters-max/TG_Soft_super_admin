import styles from "./Loading.module.css";

type LoadingProps = {
  label?: string;
  size?: "regular" | "compact";
  className?: string;
};

export function Loading({
  label = "loading",
  size = "regular",
  className,
}: LoadingProps) {
  return (
    <div
      className={`${styles.loader} ${size === "compact" ? styles.compact : ""} ${className ?? ""}`}
      role="status"
      aria-label={label}
    >
      <div className={`${styles.ring} ${styles.ringOne}`} aria-hidden="true" />
      <div className={`${styles.ring} ${styles.ringTwo}`} aria-hidden="true" />
      <div className={`${styles.ring} ${styles.ringThree}`} aria-hidden="true" />
      <div className={`${styles.ring} ${styles.ringFour}`} aria-hidden="true" />
      <span className={styles.text} aria-hidden="true">loading</span>
    </div>
  );
}
