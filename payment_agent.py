# Decides if a payment should be Approved, Escalated, or Denied.
# Step 1: run simple rule checks.
# Step 2: ask an AI model on Amazon Bedrock to make the final decision and explain it.
# If Bedrock is not available, we use the rule checks alone.

import json
import os
import re

import boto3
from dotenv import load_dotenv

load_dotenv()

# Payments above this amount need a human to look at them
amount_that_needs_human_review = 5000.00

# The AI model we use on Bedrock (Amazon Nova Lite is cheap and fast)
bedrock_model_id = os.getenv("BEDROCK_MODEL_ID", "amazon.nova-lite-v1:0")

allowed_decisions = ["Approve", "Escalate", "Deny"]


def review_payment(invoice_details):
    checks = run_rule_checks(invoice_details)
    rule_decision, rule_reason = decide_from_checks(checks)

    # No AWS keys means demo mode, so only use the rules
    if not os.getenv("AWS_ACCESS_KEY_ID"):
        checks.append({"name": "Decided by", "result": "pass", "note": "Rule checks (demo mode)"})
        return {"decision": rule_decision, "reason": rule_reason, "checks": checks}

    try:
        ai_decision, ai_reason = ask_bedrock_for_decision(invoice_details, checks)
    except Exception as problem:
        print("Bedrock error:", problem)
        checks.append({"name": "Decided by", "result": "warning", "note": "Rule checks (AI unavailable)"})
        return {"decision": rule_decision, "reason": rule_reason, "checks": checks}

    # Safety rule: the AI can never approve a payment that failed a rule check
    if ai_decision == "Approve" and rule_decision != "Approve":
        ai_decision = rule_decision
        ai_reason = ai_reason + " (Changed to " + rule_decision + " because a rule check did not pass.)"

    checks.append({"name": "Decided by", "result": "pass", "note": "Amazon Bedrock AI agent"})
    return {"decision": ai_decision, "reason": ai_reason, "checks": checks}


def run_rule_checks(invoice_details):
    # Each check has a name, a result ("pass", "warning", or "fail"), and a short note
    checks = []

    # Check 1: are the important details there?
    required_fields = ["vendor_name", "invoice_number", "invoice_date", "total_amount"]
    missing_fields = [field_name.replace("_", " ") for field_name in required_fields
                      if not invoice_details.get(field_name)]
    if missing_fields:
        checks.append({"name": "Required details", "result": "fail",
                       "note": "Missing " + ", ".join(missing_fields)})
    else:
        checks.append({"name": "Required details", "result": "pass", "note": "All present"})

    # Check 2: do the line items add up to the total?
    line_items = invoice_details.get("line_items", [])
    total_amount = invoice_details.get("total_amount") or 0
    line_items_total = sum(item["amount"] for item in line_items)
    if line_items and abs(line_items_total - total_amount) > 0.01:
        checks.append({"name": "Amounts match", "result": "warning",
                       "note": "Line items do not add up to the total"})
    else:
        checks.append({"name": "Amounts match", "result": "pass", "note": "Totals match"})

    # Check 3: is the amount small enough to approve without a person?
    if total_amount > amount_that_needs_human_review:
        checks.append({"name": "Amount limit", "result": "warning",
                       "note": "Over $5,000, needs human review"})
    else:
        checks.append({"name": "Amount limit", "result": "pass", "note": "Under $5,000"})

    return checks


def decide_from_checks(checks):
    check_results = [check["result"] for check in checks]
    if "fail" in check_results:
        return "Deny", "Important details are missing from this invoice."
    if "warning" in check_results:
        return "Escalate", "Something needs a closer look. Sending to a person for review."
    return "Approve", "All checks passed. Ready for payment."


def ask_bedrock_for_decision(invoice_details, checks):
    bedrock_client = boto3.client("bedrock-runtime", region_name=os.getenv("AWS_REGION", "us-east-1"))

    instructions = (
        "You are PayPilot, an AI agent that reviews payments for a government agency. "
        "Look at the invoice and the rule check results. "
        "Decide one of: Approve, Escalate, or Deny. "
        "Approve only if everything looks normal. "
        "Escalate if something is unusual, risky, or over the approval limit. "
        "Deny if important information is missing or it looks like fraud. "
        "Reply with ONLY a JSON object like this: "
        '{"decision": "Approve", "reason": "one or two short, plain sentences"}'
    )

    question = (
        "Invoice details:\n" + json.dumps(invoice_details, indent=2) +
        "\n\nRule check results:\n" + json.dumps(checks, indent=2)
    )

    bedrock_response = bedrock_client.converse(
        modelId=bedrock_model_id,
        system=[{"text": instructions}],
        messages=[{"role": "user", "content": [{"text": question}]}],
        inferenceConfig={"maxTokens": 300, "temperature": 0},
    )

    ai_answer_text = bedrock_response["output"]["message"]["content"][0]["text"]
    return read_ai_answer(ai_answer_text)


def read_ai_answer(ai_answer_text):
    # Find the JSON part of the AI's answer
    json_match = re.search(r"\{.*\}", ai_answer_text, re.DOTALL)
    if not json_match:
        raise ValueError("AI did not reply with JSON: " + ai_answer_text)

    ai_answer = json.loads(json_match.group(0))
    decision = str(ai_answer.get("decision", "")).strip().capitalize()
    reason = str(ai_answer.get("reason", "")).strip()

    if decision not in allowed_decisions:
        raise ValueError("AI gave an unknown decision: " + decision)

    return decision, reason or "No reason given."