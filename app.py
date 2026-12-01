from flask import Flask, jsonify, render_template, request

from document_reader import read_invoice
from payment_agent import review_payment

app = Flask(__name__)

# Only allow these file types to be uploaded
allowed_file_types = {".pdf", ".png", ".jpg", ".jpeg", ".tif", ".tiff"}


@app.route("/")
def home_page():
    return render_template("index.html")


@app.route("/api/review", methods=["POST"])
def review_uploaded_invoice():
    uploaded_file = request.files.get("invoice_file")

    if uploaded_file is None or uploaded_file.filename == "":
        return jsonify({"error": "Please choose a file first."}), 400

    file_name = uploaded_file.filename.lower()
    file_type = "." + file_name.rsplit(".", 1)[-1] if "." in file_name else ""
    if file_type not in allowed_file_types:
        return jsonify({"error": "Only PDF, PNG, JPG, or TIFF files are allowed."}), 400

    file_bytes = uploaded_file.read()

    # Step 1: read the invoice details
    try:
        invoice_details = read_invoice(file_bytes)
    except Exception as problem:
        print("Textract error:", problem)
        return jsonify({"error": "Could not read the invoice: " + str(problem)}), 500

    # Step 2: decide what to do with the payment
    payment_decision = review_payment(invoice_details)

    return jsonify({
        "file_name": uploaded_file.filename,
        "invoice_details": invoice_details,
        "payment_decision": payment_decision,
    })


if __name__ == "__main__":
    app.run(debug=True)