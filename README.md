# LoanWise

**Author:** [Isreal Oyarinde](https://github.com/Primus-Izzy)

## 1. Summary

LoanWise is a Google Sheets add-on that helps you generate detailed loan amortization schedules. It allows you to input loan parameters and automatically calculates the principal and interest payments for each period, providing a clear breakdown of your loan repayment over time. This tool is ideal for individuals and businesses looking to understand their loan obligations and plan their finances.

## 2. Core Features

*   **Amortization Schedule Generation:**
    *   Generate a complete loan amortization schedule based on loan amount, interest rate, term, and payment frequency.
    *   Includes columns for period, payment date, beginning balance, monthly payment, interest payment, principal payment, and ending balance.
*   **Payment Breakdown:**
    *   Clearly shows how much of each payment goes towards principal and interest.
*   **Extra Payment Impact:**
    *   Calculate the impact of extra principal payments on the loan term and total interest paid.
*   **Visualization:**
    *   Visualize the principal and interest components over the loan term using charts.

## 3. Technical Stack

*   **Backend:** Google Apps Script, leveraging Google Sheets' built-in financial functions (`PMT`, `IPMT`, `PPMT`).
*   **Frontend:** A sidebar built with HTML Service for inputting loan parameters and displaying summary information.
*   **Data Storage:** All data will be stored in the user's Google Sheet.

## 4. Implementation Roadmap

### Phase 1: Core Schedule Generation (MVP)
*   Implement the core functionality of generating a basic loan amortization schedule.
*   Create a simple sidebar UI for inputting loan parameters.

### Phase 2: Extra Payment Impact
*   Add the ability to calculate the impact of extra principal payments.

### Phase 3: Visualization
*   Integrate charts to visualize the principal and interest components over time.

### Phase 4: Loan Comparison
*   Allow users to compare different loan scenarios side-by-side.

## 5. Market and Competition

*   **Target Audience:** Individuals, small business owners, and financial planners.
*   **Key Competitors:** Many online loan calculators and some spreadsheet templates offer similar functionality. However, LoanWise provides a more integrated and automated solution within Google Sheets.
*   **Competitive Advantage:**
    *   **Automation:** Automates the creation of detailed schedules.
    *   **Integration:** Seamlessly integrated with Google Sheets.
    *   **Cost-Effective:** A free alternative to paid financial planning software.

## 6. Go-To-Market Strategy

*   **Positioning:** "Your personal loan calculator and planner."
*   **Distribution:** Publish on the Google Workspace Marketplace.
*   **Content:** Create tutorials on how to use LoanWise to manage debt and plan loan repayments.

## 7. Technical Feasibility and Quotas

*   The application is technically feasible using Google Apps Script.
*   **Quotas to consider:**
    *   There are no major quota limitations for this type of add-on.
*   **Important Considerations:**
    *   The add-on will rely on the accuracy of the user's input.
    *   The user interface should be designed to be as clear and simple as possible.
