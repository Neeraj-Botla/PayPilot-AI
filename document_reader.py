# Reads an invoice and pulls out the important details using AWS Textract.
# If there are no AWS keys, it uses sample data instead (demo mode).

import os
import re

import boto3
from dotenv import load_dotenv

# Load the AWS keys from the .env file
load_dotenv()


def read_invoice(file_bytes):
    if not os.getenv("AWS_ACCESS_KEY_ID"):
        return get_sample_invoice()

    textract_client = boto3.client("textract", region_name=os.getenv("AWS_REGION", "us-east-1"))

    # Ask Textract to read the invoice
    textract_response = textract_client.analyze_expense(Document={"Bytes": file_bytes})

    return pull_details_from_textract(textract_response)


def pull_details_from_textract(textract_response):
    invoice_details = {
        "vendor_name": "",
        "invoice_number": "",
        "invoice_date": "",
        "total_amount": 0,
        "line_items": [],
    }

    expense_documents = textract_response.get("ExpenseDocuments", [])
    if not expense_documents:
        return invoice_details

    first_document = expense_documents[0]

    # Summary fields are things like vendor name, date, and total
    summary_values = {}
    for field in first_document.get("SummaryFields", []):
        field_type = field.get("Type", {}).get("Text", "")
        field_value = field.get("ValueDetection", {}).get("Text", "").strip()
        # Keep the first value we find for each type
        if field_type and field_value and field_type not in summary_values:
            summary_values[field_type] = field_value

    invoice_details["vendor_name"] = summary_values.get("VENDOR_NAME", "")
    invoice_details["invoice_number"] = summary_values.get("INVOICE_RECEIPT_ID", "")
    invoice_details["invoice_date"] = summary_values.get("INVOICE_RECEIPT_DATE", "")

    total_text = summary_values.get("TOTAL") or summary_values.get("AMOUNT_DUE") or ""
    invoice_details["total_amount"] = turn_text_into_money(total_text)

    # Line items are each thing that was bought
    for line_item_group in first_document.get("LineItemGroups", []):
        for line_item in line_item_group.get("LineItems", []):
            item_description = ""
            item_price = 0
            for field in line_item.get("LineItemExpenseFields", []):
                field_type = field.get("Type", {}).get("Text", "")
                field_value = field.get("ValueDetection", {}).get("Text", "").strip()
                if field_type == "ITEM":
                    item_description = field_value
                elif field_type == "PRICE":
                    item_price = turn_text_into_money(field_value)
            if item_description or item_price:
                invoice_details["line_items"].append(
                    {"description": item_description or "Item", "amount": item_price}
                )

    return invoice_details


def turn_text_into_money(money_text):
    # Turns text like "$1,250.00" into the number 1250.0
    only_numbers = re.sub(r"[^0-9.\-]", "", money_text or "")
    try:
        return float(only_numbers)
    except ValueError:
        return 0


def get_sample_invoice():
    return {
        "vendor_name": "Blue Ridge Office Supply",
        "invoice_number": "INV-10482",
        "invoice_date": "2026-11-20",
        "total_amount": 1250.00,
        "line_items": [
            {"description": "Printer paper (20 boxes)", "amount": 600.00},
            {"description": "Ink cartridges", "amount": 650.00},
        ],
    }