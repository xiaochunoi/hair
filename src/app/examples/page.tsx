import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import hairstyleExample from "../../../public/examples/02-hairstyle.png";
import makeupOutfitExample from "../../../public/examples/04-makeup-outfit.png";
import styles from "./ExamplesPage.module.css";

export const metadata: Metadata = {
  title: "形象报告效果示例",
  description: "查看两张上传原图与五张个人形象分析报告的完整效果示例"
};

const sourcePhotos = [
  {
    src: "/examples/source-face.png",
    title: "大头照",
    description: "正面、清晰、光线均匀，完整露出脸型、五官和发型。"
  },
  {
    src: "/examples/source-full-body.png",
    title: "全身照",
    description: "自然站立并完整露出身形，便于分析身材比例与穿搭方向。"
  }
];

const reports = [
  {
    src: "/examples/01-face-analysis.png",
    number: "01",
    title: "脸型五官分析",
    description: "识别脸型、五官比例与个人视觉特征。"
  },
  {
    src: hairstyleExample,
    number: "02",
    title: "发型推荐",
    description: "结合脸型与气质，给出更适合的发型方向。"
  },
  {
    src: "/examples/03-glasses.png",
    number: "03",
    title: "眼镜分析",
    description: "分析镜框形状、尺寸和风格的适配方向。"
  },
  {
    src: makeupOutfitExample,
    number: "04",
    title: "妆容与穿搭",
    description: "提供色彩、妆容和日常穿搭的组合建议。"
  },
  {
    src: "/examples/05-final-report.png",
    number: "05",
    title: "最终形象报告",
    description: "汇总个人优势与可直接执行的整体升级方案。"
  }
];

export default function ExamplesPage() {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <Link className={styles.backLink} href="/upload" aria-label="返回上传页">
          <span aria-hidden="true">←</span>
          返回生成台
        </Link>
        <div className={styles.headerActions}>
          <span>完整效果示例</span>
          <Link href="/upload">上传我的照片</Link>
        </div>
      </header>

      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          <span className={styles.eyebrow}>2 张原图 · 5 张 9:16 报告</span>
          <h1>从真实照片到<br />完整形象升级方案</h1>
          <p>
            上传一张清晰大头照和一张全身照，系统将从脸型五官、发型、眼镜、妆容与穿搭等方向，生成五张可保存的视觉报告。
          </p>
          <div className={styles.heroActions}>
            <Link className={styles.primaryAction} href="/upload">开始生成我的报告</Link>
            <a className={styles.secondaryAction} href="#report-gallery">查看五张报告</a>
          </div>
        </div>
        <div className={styles.heroPreview} aria-label="示例报告预览">
          {reports.slice(0, 3).map((report) => (
            <figure className={styles.previewCard} key={report.number}>
              <Image
                src={report.src}
                alt={`${report.title}示例预览`}
                fill
                sizes="(max-width: 760px) 47vw, (max-width: 1080px) 23vw, 285px"
                priority={report.number === "02"}
              />
            </figure>
          ))}
        </div>
      </section>

      <section className={styles.section} aria-labelledby="source-heading">
        <div className={styles.sectionHeading}>
          <div>
            <span>上传素材</span>
            <h2 id="source-heading">只需要两张照片</h2>
          </div>
          <p>建议使用本人近期真实照片，不要使用多人合照、重度滤镜或遮挡五官的图片。</p>
        </div>

        <div className={styles.sourceGrid}>
          {sourcePhotos.map((photo, index) => (
            <article className={styles.sourceCard} key={photo.src}>
              <div className={styles.sourceImageWrap}>
                <Image
                  src={photo.src}
                  alt={`示例上传${photo.title}`}
                  fill
                  sizes="(max-width: 420px) 108px, (max-width: 760px) 34vw, (max-width: 1080px) 150px, 260px"
                  priority={index === 0}
                />
                <span>原图 {String(index + 1).padStart(2, "0")}</span>
              </div>
              <div className={styles.sourceCopy}>
                <strong>{photo.title}</strong>
                <p>{photo.description}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className={`${styles.section} ${styles.reportSection}`} id="report-gallery" aria-labelledby="report-heading">
        <div className={styles.sectionHeading}>
          <div>
            <span>生成结果</span>
            <h2 id="report-heading">五类形象分析报告</h2>
          </div>
          <p>每张报告均为竖版高清图片，可在生成完成后逐张查看并下载保存。</p>
        </div>

        <div className={styles.reportGrid}>
          {reports.map((report) => (
            <article className={styles.reportCard} key={report.number}>
              <div className={styles.reportImageWrap}>
                <Image
                  src={report.src}
                  alt={`${report.title}效果示例`}
                  fill
                  sizes="(max-width: 760px) 50vw, (max-width: 1080px) 33vw, 20vw"
                />
                <span>{report.number}</span>
              </div>
              <div className={styles.reportCopy}>
                <strong>{report.title}</strong>
                <p>{report.description}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.closing}>
        <span>准备好了吗？</span>
        <h2>上传两张照片，看看更适合你的形象方向</h2>
        <p>实际生成内容会根据你的照片特征进行个性化分析，示例仅用于展示报告结构与视觉效果。</p>
        <Link href="/upload">立即上传照片</Link>
      </section>
    </main>
  );
}
