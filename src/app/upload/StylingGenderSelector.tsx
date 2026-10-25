"use client";

import type { StylingGender } from "@/lib/domain/styling-gender";
import styles from "./StylingGenderSelector.module.css";

const options: { value: StylingGender; title: string; description: string; image: string }[] = [
  { value: "male", title: "男士形象升级", description: "发型 · 眼镜 · 穿搭 · 面部分析", image: "/styling-male.webp" },
  { value: "female", title: "女士形象升级", description: "妆容 · 发型 · 穿搭 · 面部分析", image: "/styling-female.webp" }
];

export default function StylingGenderSelector({ value, disabled, onChange }: {
  value: StylingGender;
  disabled: boolean;
  onChange: (gender: StylingGender) => void;
}) {
  return (
    <section className={styles.selector} aria-label="选择你的形象方案">
      <div className={styles.intro}>
        <h2>选择你的形象方案</h2>
        <p>选择男士或女士方案，匹配对应的发型参考图与设计提示词。</p>
      </div>
      <div className={styles.options} role="group" aria-label="男女形象方案">
        {options.map((option) => {
          const selected = value === option.value;
          return (
            <button
              key={option.value}
              type="button"
              className={`${styles.option} ${selected ? styles.selected : ""}`}
              aria-pressed={selected}
              disabled={disabled}
              onClick={() => onChange(option.value)}
            >
              <img src={option.image} alt="" width={104} height={104} />
              <span className={styles.copy}>
                <strong>{option.title}</strong>
                <span className={styles.description}>{option.description}</span>
                <span className={styles.state}><i aria-hidden="true">{selected ? "✓" : ""}</i>{selected ? "当前选择" : "点击切换"}</span>
              </span>
            </button>
          );
        })}
      </div>
      {disabled ? <p className={styles.locked} role="status">生成中不能切换方案，完成后可重新选择。</p> : null}
    </section>
  );
}
