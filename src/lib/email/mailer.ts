import nodemailer from "nodemailer";

type VerificationCodeMail = {
  to: string;
  code: string;
  expiresInMinutes: number;
};

export async function sendRegistrationVerificationCode({ to, code, expiresInMinutes }: VerificationCodeMail) {
  await sendVerificationCodeMail({
    to,
    code,
    expiresInMinutes,
    consoleLabel: "email verification",
    consoleMessage: `${to} 的注册验证码是 ${code}，${expiresInMinutes} 分钟内有效。`,
    subject: "【AI形象报告生成台】注册验证码",
    intro: "你的注册验证码是："
  });
}

export async function sendPasswordResetVerificationCode({ to, code, expiresInMinutes }: VerificationCodeMail) {
  await sendVerificationCodeMail({
    to,
    code,
    expiresInMinutes,
    consoleLabel: "password reset verification",
    consoleMessage: `${to} 的重置密码验证码是 ${code}，${expiresInMinutes} 分钟内有效。`,
    subject: "【AI形象报告生成台】重置密码验证码",
    intro: "你的重置密码验证码是："
  });
}

async function sendVerificationCodeMail(input: VerificationCodeMail & {
  consoleLabel: string;
  consoleMessage: string;
  subject: string;
  intro: string;
}) {
  const provider = (process.env.EMAIL_PROVIDER || (process.env.NODE_ENV === "production" ? "smtp" : "console")).trim().toLowerCase();
  if (provider === "console") {
    console.info(`[${input.consoleLabel}] ${input.consoleMessage}`);
    return;
  }
  if (provider !== "smtp") {
    throw new Error(`不支持的邮件服务 EMAIL_PROVIDER=${provider}`);
  }

  const transporter = nodemailer.createTransport({
    host: requiredEnv("SMTP_HOST"),
    port: Number.parseInt(process.env.SMTP_PORT || "587", 10),
    secure: process.env.SMTP_SECURE === "true",
    auth: { user: requiredEnv("SMTP_USER"), pass: requiredEnv("SMTP_PASS") }
  });

  await transporter.sendMail({
    from: requiredEnv("EMAIL_FROM"),
    to: input.to,
    subject: input.subject,
    text: `${input.intro}${input.code}，${input.expiresInMinutes} 分钟内有效。若非本人操作，请忽略本邮件。`,
    html: `<p>${input.intro}</p><p style="font-size:24px;font-weight:700;letter-spacing:4px;">${input.code}</p><p>${input.expiresInMinutes} 分钟内有效。若非本人操作，请忽略本邮件。</p>`
  });
}

function requiredEnv(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`缺少 ${name} 邮件配置`);
  return value;
}
