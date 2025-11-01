import { FlowAttribute } from "../models/FlowAttribute";
import { FlowElement } from "../models/FlowElement";
import { Flow } from "../models/Flow";
import { FlowNode } from "../models/FlowNode";
import { ResultDetails } from "../models/ResultDetails";
import { RuleResult } from "../models/RuleResult";

interface DescriptionSuppression {
  suppressAll: boolean;
  ruleNames: Set<string>;
}

const SUPPRESS_WARNINGS_REGEX = /@suppresswarnings\s*\(\s*['"]([^'"\n]+)['"]\s*\)/gi;

export function applyFlowDescriptionSuppressions(
  ruleResult: RuleResult,
  flow?: Flow
): RuleResult {
  const flowSuppression = extractSuppressionFromFlow(flow);

  if (shouldSuppressRule(ruleResult.ruleName, flowSuppression)) {
    ruleResult.details = [];
    ruleResult.occurs = false;
    return ruleResult;
  }

  if (!ruleResult.details || ruleResult.details.length === 0) {
    return ruleResult;
  }

  const filteredDetails = (ruleResult.details as ResultDetails[]).filter((detail) => {
    return !shouldSuppressDetail(detail, ruleResult.ruleName, flowSuppression);
  });

  if (filteredDetails.length !== ruleResult.details.length) {
    ruleResult.details = filteredDetails;
    ruleResult.occurs = filteredDetails.length > 0;
  }

  return ruleResult;
}

function shouldSuppressDetail(
  detail: ResultDetails,
  ruleName: string,
  flowSuppression?: DescriptionSuppression
): boolean {
  if (shouldSuppressRule(ruleName, flowSuppression)) {
    return true;
  }

  const suppression = extractSuppressionFromDetail(detail.violation);
  if (!suppression) {
    return false;
  }

  return shouldSuppressRule(ruleName, suppression);
}

function extractSuppressionFromDetail(
  violation: FlowAttribute | FlowElement
): DescriptionSuppression | undefined {
  if (!isFlowNode(violation)) {
    return undefined;
  }

  const description = getNodeDescription(violation);
  return extractSuppressionFromDescription(description);
}

function isFlowNode(element: FlowAttribute | FlowElement): element is FlowNode {
  return element instanceof FlowNode || element.metaType === "node";
}

function getNodeDescription(node: FlowNode): string | undefined {
  const element = node.element as Record<string, unknown>;
  const description = element?.["description"];
  if (typeof description === "string") {
    return description;
  }
  return undefined;
}

function extractSuppressionFromFlow(flow?: Flow): DescriptionSuppression | undefined {
  if (!flow) {
    return undefined;
  }

  const description = getFlowDescription(flow);
  return extractSuppressionFromDescription(description);
}

function getFlowDescription(flow: Flow): string | undefined {
  const description = flow.xmldata?.description;
  if (typeof description === "string") {
    return description;
  }
  return undefined;
}

function extractSuppressionFromDescription(
  description?: string
): DescriptionSuppression | undefined {
  if (!description) {
    return undefined;
  }

  const suppression: DescriptionSuppression = {
    suppressAll: false,
    ruleNames: new Set<string>(),
  };

  SUPPRESS_WARNINGS_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = SUPPRESS_WARNINGS_REGEX.exec(description)) !== null) {
    const values = match[1].split(",");
    for (const rawValue of values) {
      const trimmedValue = rawValue.trim();
      if (!trimmedValue) {
        continue;
      }

      if (isGeneralSuppressionToken(trimmedValue)) {
        suppression.suppressAll = true;
        continue;
      }

      const normalizedRuleName = normalizeRuleName(trimmedValue);
      if (normalizedRuleName) {
        suppression.ruleNames.add(normalizedRuleName);
      }
    }
  }

  if (!suppression.suppressAll && suppression.ruleNames.size === 0) {
    return undefined;
  }

  return suppression;
}

function shouldSuppressRule(
  ruleName: string,
  suppression?: DescriptionSuppression
): boolean {
  if (!suppression) {
    return false;
  }

  if (suppression.suppressAll) {
    return true;
  }

  return suppression.ruleNames.has(ruleName.toLowerCase());
}

function isGeneralSuppressionToken(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  return (
    normalized === "flowscanner" ||
    normalized === "flowscanner.all" ||
    normalized === "flowscanner.*" ||
    normalized === "all" ||
    normalized === "*"
  );
}

function normalizeRuleName(value: string): string | undefined {
  const cleaned = value.replace(/^flowscanner\./i, "").trim();
  if (!cleaned) {
    return undefined;
  }
  return cleaned.toLowerCase();
}
