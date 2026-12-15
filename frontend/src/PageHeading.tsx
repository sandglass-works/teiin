import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { useLocation } from "react-router";

/** ページに着いたら見出しから読めるようにする。同じページ内の更新ではフォーカスを保つ。 */
export default function PageHeading({
  title,
  className,
  children = title,
}: {
  title: string;
  className: string;
  children?: ReactNode;
}) {
  const { pathname } = useLocation();
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.title = `${title} | teiin`;
  }, [title]);

  // 表示直後に選んだ入力欄やリンクからフォーカスを奪わないよう、描画前に移す。
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [pathname]);

  return (
    <h1 ref={heading} tabIndex={-1} className={className}>
      {children}
    </h1>
  );
}
