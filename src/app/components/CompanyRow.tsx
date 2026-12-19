import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import type { Company } from "../../core";
import { companyHash } from "../route";

interface Props {
  company: Company;
  /** 業種・都道府県などの補足 */
  meta: string;
  /** 右側に出す判定など */
  trailing?: ReactNode;
}

/** 会社1件分の行。判定画面へのリンク（戻るボタンが効く） */
export function CompanyRow({ company, meta, trailing }: Props) {
  return (
    <li data-testid="company-row">
      <a className="row" href={companyHash(company.edinetCode)}>
        <span className="row-main">
          <span className="row-name">{company.name}</span>
          <span className="sub">{meta}</span>
          {trailing}
        </span>
        <ChevronRight size={20} aria-hidden="true" className="row-chevron" />
      </a>
    </li>
  );
}
