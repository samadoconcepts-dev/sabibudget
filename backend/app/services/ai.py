from typing import Protocol, Any

class InsightProvider(Protocol):
    async def create_insights(self, financial_summary: dict[str, Any]) -> list[dict[str, Any]]:
        """Return structured insights using only the supplied aggregated summary."""

class DeterministicInsightProvider:
    """Fallback that derives plain-language insights only from calculated figures."""
    async def create_insights(self, financial_summary: dict[str, Any]) -> list[dict[str, Any]]:
        income = financial_summary.get("income", 0)
        expenses = financial_summary.get("expenses", 0)
        count = financial_summary.get("transaction_count", 0)
        if not count:
            return [{"title":"Add your first financial record","description":"There are no transactions in this period yet. Record income and expenses to start receiving useful insights.","type":"activity","priority":"normal","figures":{"transaction_count":0}}]
        insights = [{
            "title":"Recorded cash flow",
            "description":f"Recorded income is ₦{income:,.2f} and expenses are ₦{expenses:,.2f}. Net recorded cash flow is ₦{income-expenses:,.2f}.",
            "type":"cash_flow","priority":"normal",
            "figures":{"income":str(income),"expenses":str(expenses),"net":str(income-expenses)}
        }]
        top = financial_summary.get("top_category")
        if top:
            insights.append({"title":"Largest spending category","description":f"{top['name']} is the largest recorded expense category at ₦{top['amount']:,.2f}.","type":"spending","priority":"normal","figures":top})
        return insights

def get_insight_provider() -> InsightProvider:
    # The MVP defaults to deterministic analytics. A provider can be added behind this contract
    # when server-side AI credentials and a privacy-reviewed prompt are configured.
    return DeterministicInsightProvider()
