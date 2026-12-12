import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ApiError,
  teamApi,
  type TeamEarnings,
  type TeamLead,
  type TeamLeadInput,
  type TeamMember,
  type TeamPartnerNotification,
  type TeamPayoutDetailsInput,
  type TeamTrainingItem,
} from '../api'
import { contactPhone } from '../constants/data'
import { indianStates } from '../constants/indianStates'

const indianPhone = /^[6-9]\d{9}$/
const panNumberFormat = /^[A-Z]{3}[ABCFGHLJPT][A-Z][0-9]{4}[A-Z]$/
const aadhaarNumberFormat = /^[2-9][0-9]{11}$/
const maxFileSize = 10 * 1024 * 1024
type LoanType = 'Personal Loan' | 'Home Loan' | 'Business Loan'
type CalculatorLoanType = LoanType
type TeamLanguage = 'en' | 'hi'
type LoanField = { id: string; label: string; placeholder?: string; options?: string[] }
type LoanDocument = { id: string; label: string; requirement: string; applicableTo?: string }
type LoanDocumentGroup = { key: string; title: string; audience?: 'applicant' | 'property' | 'business'; items: LoanDocument[] }
type ManualDocument = { key: string; name: string }
type EligibilityForm = {
  age: number
  homeIncomeType: 'salaried' | 'self_employed' | 'nri'
  loanAmount: number
  monthlyIncome: number
  monthlyObligations: number
  annualRate: number
  tenureMonths: number
  salaryCategory: 'this_bank_salary' | 'other_bank_salary' | 'bank_employee'
  workExperienceYears: number
  employerType: 'MNC' | 'Public limited' | 'Private limited' | 'Other'
  qualification: 'Graduation' | 'Diploma' | 'Other'
  creditScore: number
  businessYears: number
  annualTurnover: number
  profitableYears: number
  monthlyBusinessProfit: number
  businessConstitution: 'Sole proprietor' | 'Partnership firm' | 'Private limited company' | 'Trust' | 'LLP' | 'Other'
  businessSector: 'Manufacturing' | 'Trading' | 'Services' | 'Other'
}
type EligibilityCheckStatus = 'met' | 'review' | 'not-met'
type EligibilityCheck = { label: string; detail: string; status: EligibilityCheckStatus }

const loanTypes: LoanType[] = ['Personal Loan', 'Home Loan', 'Business Loan']
const initialEligibilityForm: EligibilityForm = {
  age: 30,
  homeIncomeType: 'salaried',
  loanAmount: 5_000_000,
  monthlyIncome: 125_000,
  monthlyObligations: 0,
  annualRate: 8.5,
  tenureMonths: 240,
  salaryCategory: 'other_bank_salary',
  workExperienceYears: 3,
  employerType: 'Private limited',
  qualification: 'Graduation',
  creditScore: 780,
  businessYears: 5,
  annualTurnover: 5_000_000,
  profitableYears: 2,
  monthlyBusinessProfit: 200_000,
  businessConstitution: 'Sole proprietor',
  businessSector: 'Services',
}
type TeamTab = 'overview' | 'submit' | 'leads' | 'notifications' | 'training' | 'offers' | 'calculator' | 'eligibility' | 'earnings' | 'account' | 'settings' | 'leadDetails'
type StandardTeamTab = Exclude<TeamTab, 'leadDetails'>
const teamTabPaths: Record<StandardTeamTab, string> = {
  overview: '/join-our-team',
  submit: '/join-our-team/submit',
  leads: '/join-our-team/leads',
  notifications: '/join-our-team/notifications',
  training: '/join-our-team/training',
  offers: '/join-our-team/offers',
  calculator: '/join-our-team/loan-calculator',
  eligibility: '/join-our-team/eligibility-checker',
  earnings: '/join-our-team/earnings',
  account: '/join-our-team/account',
  settings: '/join-our-team/settings',
}

const teamLanguageStorageKey = 'dhanvia-partner-language'
const hindiTranslations: Record<string, string> = {
  'Partner account': 'पार्टनर खाता',
  'Partner dashboard': 'पार्टनर डैशबोर्ड',
  'Partner account options': 'पार्टनर खाते के विकल्प',
  'Partner workspace': 'पार्टनर वर्कस्पेस',
  'Overview': 'अवलोकन',
  'Submit a lead': 'लीड भेजें',
  'My leads': 'मेरी लीड',
  'Notifications': 'सूचनाएँ',
  'Training': 'प्रशिक्षण',
  'Offers': 'ऑफ़र',
  'Interest Rate for Business Loan': 'बिज़नेस लोन की ब्याज दर',
  'Starting from 10.75%*': '10.75%* से शुरू',
  'Terms & Conditions Apply*': 'नियम और शर्तें लागू*',
  'View Rates': 'दरें देखें',
  'Hide Rates': 'दरें छिपाएँ',
  'Business loan rate information': 'बिज़नेस लोन दर की जानकारी',
  'The displayed rate is a starting rate only. Final rates depend on lender assessment, applicant eligibility, credit profile, loan amount, and loan terms.': 'दिखाई गई दर केवल शुरुआती दर है। अंतिम दर ऋणदाता के मूल्यांकन, आवेदक की पात्रता, क्रेडिट प्रोफ़ाइल, ऋण राशि और ऋण की शर्तों पर निर्भर करती है।',
  'Calculate a business loan EMI': 'बिज़नेस लोन EMI की गणना करें',
  '3% Commission on Verified Disbursements': 'सत्यापित ऋण वितरण पर 3% कमीशन',
  'Eligible partners earn 3% of each loan’s verified disbursed amount after disbursement and verification. Commission approval and payout are tracked in Earnings.': 'पात्र पार्टनर को वितरण और सत्यापन के बाद प्रत्येक ऋण की सत्यापित वितरित राशि का 3% कमीशन मिलता है। कमीशन की स्वीकृति और भुगतान Earnings में देखें।',
  'Free Loan Calculator & Eligibility Checker': 'मुफ़्त लोन कैलकुलेटर और पात्रता जाँच',
  'Estimate EMI, total interest, and initial eligibility for home, personal, and business loans using the tools in your dashboard.': 'अपने डैशबोर्ड के टूल से होम, पर्सनल और बिज़नेस लोन की EMI, कुल ब्याज और शुरुआती पात्रता का अनुमान लगाएँ।',
  'Open Loan Calculator': 'लोन कैलकुलेटर खोलें',
  'Open Eligibility Checker': 'पात्रता जाँच खोलें',
  'Training resources': 'प्रशिक्षण सामग्री',
  'Watch the video and review the materials shared by your admin.': 'वीडियो देखें और एडमिन द्वारा साझा की गई सामग्री पढ़ें।',
  'No training materials have been published yet.': 'अभी तक कोई प्रशिक्षण सामग्री प्रकाशित नहीं हुई है।',
  'Open PDF material': 'PDF सामग्री खोलें',
  'Download PDF guide': 'PDF गाइड डाउनलोड करें',
  'Video': 'वीडियो',
  'PDF': 'PDF',
  'Guide': 'गाइड',
  'Loan calculator': 'लोन कैलकुलेटर',
  'Quick eligibility check': 'त्वरित पात्रता जाँच',
  'Compare a quick affordability estimate with key lender criteria.': 'त्वरित भुगतान क्षमता अनुमान की तुलना मुख्य ऋणदाता मानदंडों से करें।',
  'Check eligibility': 'पात्रता जाँचें',
  'Eligibility checker': 'पात्रता जाँच',
  'Age': 'आयु',
  'Monthly net income': 'मासिक शुद्ध आय',
  'Monthly business profit': 'मासिक व्यवसाय लाभ',
  'Existing monthly obligations': 'मौजूदा मासिक देनदारियाँ',
  'Annual interest rate': 'वार्षिक ब्याज दर',
  'Estimated eligible loan amount': 'अनुमानित पात्र ऋण राशि',
  'Estimated EMI': 'अनुमानित EMI',
  'budget': 'बजट',
  'per month': 'प्रति माह',
  'Eligibility criteria and documents': 'पात्रता मानदंड और दस्तावेज़',
  'This is an indicative screen using an illustrative 50% income/profit repayment-capacity assumption, not a lender decision or loan approval.': 'यह 50% आय/लाभ भुगतान क्षमता की अनुमानित धारणा पर आधारित केवल एक प्रारंभिक जाँच है, ऋणदाता का निर्णय या ऋण स्वीकृति नहीं।',
  'Open loan calculator': 'लोन कैलकुलेटर खोलें',
  'Close loan calculator': 'लोन कैलकुलेटर बंद करें',
  'Estimate your monthly EMI and total interest for home, personal, and business loans.': 'होम, पर्सनल और बिज़नेस लोन की मासिक EMI और कुल ब्याज का अनुमान लगाएँ।',
  'Choose loan type': 'लोन का प्रकार चुनें',
  'Interest rate (annual)': 'ब्याज दर (वार्षिक)',
  'Tenure (months)': 'अवधि (महीने)',
  'months': 'महीने',
  'Monthly EMI': 'मासिक EMI',
  'Total interest payable': 'कुल देय ब्याज',
  'Total repayment': 'कुल भुगतान',
  'Principal amount': 'मूल ऋण राशि',
  'Illustrative estimate only; default rate and term are examples. Actual EMI may vary by lender, fees, and loan terms.': 'यह केवल अनुमान है; डिफ़ॉल्ट ब्याज दर और अवधि उदाहरण हैं। वास्तविक EMI ऋणदाता, शुल्क और लोन की शर्तों के अनुसार बदल सकती है।',
  'Quick EMI estimate': 'EMI का त्वरित अनुमान',
  'Estimate only; actual offers vary by lender.': 'केवल अनुमान; वास्तविक ऑफ़र ऋणदाता के अनुसार बदल सकते हैं।',
  'Earnings': 'कमाई',
  'Account': 'खाता',
  'Settings': 'सेटिंग्स',
  'More': 'और',
  'Close menu': 'मेन्यू बंद करें',
  'Manage preferences and review the partner program policy.': 'अपनी प्राथमिकताएँ प्रबंधित करें और पार्टनर कार्यक्रम नीति पढ़ें।',
  'Partner Program Terms & Conditions': 'पार्टनर कार्यक्रम के नियम और शर्तें',
  'Read these terms before submitting or managing customer referrals.': 'ग्राहक रेफ़रल सबमिट या प्रबंधित करने से पहले ये शर्तें पढ़ें।',
  'Sign out': 'साइन आउट',
  'PARTNER WORKSPACE': 'पार्टनर वर्कस्पेस',
  'WORKSPACE': 'वर्कस्पेस',
  'Good morning': 'सुप्रभात',
  'Good afternoon': 'नमस्कार',
  'Good evening': 'शुभ संध्या',
  'Share a customer’s loan requirement.': 'ग्राहक की ऋण आवश्यकता साझा करें।',
  'Leads submitted from your partner account.': 'आपके पार्टनर खाते से भेजी गई लीड।',
  'Review the customer information, documents, and referral history.': 'ग्राहक की जानकारी, दस्तावेज़ और रेफ़रल इतिहास देखें।',
  'Track your 3% commission on verified disbursed loans and manage payout details.': 'सत्यापित ऋण वितरण पर अपना 3% कमीशन देखें और भुगतान विवरण प्रबंधित करें।',
  'Your partner contact details and account status.': 'आपके पार्टनर संपर्क विवरण और खाते की स्थिति।',
  'Your referral progress': 'आपके रेफ़रल की प्रगति',
  'Follow each referral as it moves through the Dhanvia process.': 'Dhanvia प्रक्रिया में हर रेफ़रल की प्रगति देखें।',
  'Track referrals here.': 'अपने रेफ़रल यहाँ देखें।',
  'referral': 'रेफ़रल',
  'referrals': 'रेफ़रल',
  'of your referrals completed': 'रेफ़रल पूरे हुए',
  'completed out of': 'पूरे हुए, कुल',
  'See all referrals': 'सभी रेफ़रल देखें',
  'Total referrals': 'कुल रेफ़रल',
  'Shared with Dhanvia': 'Dhanvia के साथ साझा किए',
  'In progress': 'प्रगति में',
  'Being followed up': 'फ़ॉलो-अप जारी',
  'Completed': 'पूरे हुए',
  'Successfully completed': 'सफलतापूर्वक पूरे हुए',
  'Build your referral network': 'अपना रेफ़रल नेटवर्क बनाएँ',
  'Help customers find a loan option that fits their needs.': 'ग्राहकों को उनकी ज़रूरत के अनुसार ऋण विकल्प खोजने में मदद करें।',
  'Find loans for customers.': 'ग्राहकों के लिए ऋण खोजें।',
  'Start with a customer who needs financing': 'वित्तीय सहायता चाहने वाले ग्राहक से शुरुआत करें',
  'Refer a customer': 'ग्राहक रेफ़र करें',
  'Share their loan requirements and contact details securely, then follow progress from your referrals page.': 'उनकी ऋण आवश्यकताएँ और संपर्क विवरण सुरक्षित रूप से साझा करें, फिर रेफ़रल पेज पर प्रगति देखें।',
  'Share loan needs securely; track progress here.': 'ऋण की ज़रूरत सुरक्षित रूप से साझा करें; प्रगति यहाँ देखें।',
  'Submit a customer referral': 'ग्राहक का रेफ़रल भेजें',
  'Partner tip': 'पार्टनर सुझाव',
  'Get the customer’s permission before sharing their details, and make sure the information is accurate.': 'विवरण साझा करने से पहले ग्राहक की अनुमति लें और जानकारी सही होने की पुष्टि करें।',
  'Get permission before sharing customer details.': 'ग्राहक का विवरण साझा करने से पहले अनुमति लें।',
  'Know where your commission stands': 'अपने कमीशन की स्थिति जानें',
  'Your commission': 'आपका कमीशन',
  'Eligible partners earn 3% of the verified disbursed loan amount. View review and payout updates in Earnings.': 'पात्र पार्टनर सत्यापित वितरित ऋण राशि का 3% कमाते हैं। कमाई में समीक्षा और भुगतान अपडेट देखें।',
  'Earn 3% on verified disbursed loans. Track payouts here.': 'सत्यापित ऋण वितरण पर 3% कमाएँ। भुगतान यहाँ देखें।',
  'View earnings': 'कमाई देखें',
  'Recent referrals': 'हाल के रेफ़रल',
  'Your latest submitted customer leads': 'आपकी हाल ही में भेजी गई ग्राहक लीड',
  'View all': 'सभी देखें',
  'No referrals yet. Submit a lead to see its progress here.': 'अभी कोई रेफ़रल नहीं है। प्रगति देखने के लिए लीड भेजें।',
  'No referrals yet.': 'अभी कोई रेफ़रल नहीं।',
  'Referral pipeline': 'रेफ़रल प्रक्रिया',
  'Current status of your leads': 'आपकी लीड की वर्तमान स्थिति',
  'Lead updates': 'लीड अपडेट',
  'Partner update': 'पार्टनर अपडेट',
  'Your notification history for lead progress and commissions.': 'लीड की प्रगति और कमीशन के नोटिफ़िकेशन का इतिहास।',
  'unread': 'अपठित',
  'No updates yet. Status changes will appear here.': 'अभी कोई अपडेट नहीं है। स्थिति में बदलाव यहाँ दिखेंगे।',
  'Read': 'पढ़ा गया',
  'Mark read': 'पढ़ा हुआ चिह्नित करें',
  'Loading…': 'लोड हो रहा है…',
  'Dhanvia loading...': 'Dhanvia लोड हो रहा है...',
  'Load older updates': 'पुराने अपडेट लोड करें',
  'Loading your earnings…': 'आपकी कमाई लोड हो रही है…',
  'Total earnings': 'कुल कमाई',
  'Pending commission': 'लंबित कमीशन',
  'Approved commission': 'स्वीकृत कमीशन',
  'Paid commission': 'भुगतान किया गया कमीशन',
  'Pending, approved and paid': 'लंबित, स्वीकृत और भुगतान किया गया',
  'Waiting for admin review': 'एडमिन समीक्षा की प्रतीक्षा में',
  'Approved, not yet paid': 'स्वीकृत, भुगतान बाकी',
  'Recorded payouts': 'दर्ज भुगतान',
  'Payment details': 'भुगतान विवरण',
  'Bank information is encrypted and only shared with authorized Dhanvia admins.': 'बैंक जानकारी एन्क्रिप्ट की जाती है और केवल अधिकृत Dhanvia एडमिन के साथ साझा होती है।',
  'Optional. Add bank information here whenever you are ready; it is encrypted and only shared with authorized Dhanvia admins.': 'वैकल्पिक। जब चाहें यहाँ बैंक जानकारी जोड़ें; इसे एन्क्रिप्ट किया जाता है और केवल अधिकृत Dhanvia एडमिन के साथ साझा किया जाता है।',
  'No bank details added. This is optional and does not affect lead submission.': 'बैंक विवरण नहीं जोड़े गए हैं। यह वैकल्पिक है और लीड सबमिट करने पर इसका असर नहीं होगा।',
  'Add bank details': 'बैंक विवरण जोड़ें',
  'Bank details are optional and can be added or updated in your Account section.': 'बैंक विवरण वैकल्पिक हैं और इन्हें Account अनुभाग में जोड़ा या अपडेट किया जा सकता है।',
  'Manage payment details': 'भुगतान विवरण प्रबंधित करें',
  'Payment details saved securely. Account numbers are hidden for your protection.': 'भुगतान विवरण सुरक्षित रूप से सेव हैं। आपकी सुरक्षा के लिए खाता नंबर छिपाए गए हैं।',
  'Update details': 'विवरण अपडेट करें',
  'Your commission is under admin review. Add your bank details securely now to avoid delaying payment if it is approved.': 'आपका कमीशन एडमिन समीक्षा में है। स्वीकृति मिलने पर भुगतान में देरी से बचने के लिए अभी बैंक विवरण सुरक्षित रूप से जोड़ें।',
  'Payment details can be added after a completed referral and its disbursed loan amount are verified by an admin.': 'पूरे हुए रेफ़रल और वितरित ऋण राशि के एडमिन द्वारा सत्यापन के बाद भुगतान विवरण जोड़े जा सकते हैं।',
  'Beneficiary name': 'लाभार्थी का नाम',
  'Bank account number': 'बैंक खाता नंबर',
  'Bank name': 'बैंक का नाम',
  'IFSC code': 'IFSC कोड',
  'Account type': 'खाते का प्रकार',
  'Savings': 'बचत खाता',
  'Current': 'चालू खाता',
  'Branch': 'शाखा',
  'OPTIONAL': 'वैकल्पिक',
  'Optional': 'वैकल्पिक',
  'UPI ID': 'UPI आईडी',
  'Saving…': 'सेव हो रहा है…',
  'Save payment details': 'भुगतान विवरण सेव करें',
  'Cancel': 'रद्द करें',
  'Commission history': 'कमीशन इतिहास',
  '3% of the verified loan amount disbursed; every review and payout is recorded here.': 'सत्यापित वितरित ऋण राशि का 3%; हर समीक्षा और भुगतान यहाँ दर्ज होता है।',
  'No commissions recorded yet. A completed referral will appear here after Dhanvia verifies the disbursed amount.': 'अभी कोई कमीशन दर्ज नहीं है। Dhanvia द्वारा वितरित राशि सत्यापित करने के बाद पूरा हुआ रेफ़रल यहाँ दिखेगा।',
  'Contact details associated with this account.': 'इस खाते से जुड़े संपर्क विवरण।',
  'Partner profile': 'पार्टनर प्रोफ़ाइल',
  'Complete your contact, state, and identity details before submitting leads.': 'लीड सबमिट करने से पहले अपनी संपर्क, राज्य और पहचान संबंधी जानकारी पूरी करें।',
  'Your partner account is awaiting admin approval.': 'आपका पार्टनर खाता एडमिन की स्वीकृति की प्रतीक्षा में है।',
  'You can explore the dashboard and complete your profile now. Lead submission will be available after approval and profile completion.': 'आप अभी डैशबोर्ड देख सकते हैं और अपनी प्रोफ़ाइल पूरी कर सकते हैं। स्वीकृति और प्रोफ़ाइल पूरी होने के बाद लीड सबमिट कर पाएँगे।',
  'Complete your profile; referrals unlock after approval.': 'अपनी प्रोफ़ाइल पूरी करें; स्वीकृति के बाद रेफ़रल सबमिट करें।',
  'You can explore the portal, but lead submission is disabled until your account is approved.': 'आप पोर्टल देख सकते हैं, लेकिन खाता स्वीकृत होने तक लीड सबमिट नहीं कर सकते।',
  'Name, mobile, state and district, Aadhaar number, profile photo, and Aadhaar document are required before lead submission.': 'लीड सबमिट करने से पहले नाम, मोबाइल, राज्य और जिला, आधार नंबर, प्रोफ़ाइल फ़ोटो और आधार दस्तावेज़ देना आवश्यक है।',
  'Earnings and payout details will be available after your partner account is approved.': 'पार्टनर खाता स्वीकृत होने के बाद कमाई और भुगतान विवरण उपलब्ध होंगे।',
  'Bank and payout settings will be available after your partner account is approved.': 'पार्टनर खाता स्वीकृत होने के बाद बैंक और भुगतान सेटिंग उपलब्ध होंगी।',
  'Pending review': 'समीक्षा लंबित',
  'State': 'राज्य',
  'District': 'जिला',
  'Enter your district': 'अपना जिला दर्ज करें',
  'Verified Gmail account': 'सत्यापित Gmail खाता',
  'This is the Google account used to sign in and cannot be changed here.': 'यह साइन-इन के लिए उपयोग किया गया Google खाता है और इसे यहाँ बदला नहीं जा सकता।',
  'State / Union territory': 'राज्य / केंद्र शासित प्रदेश',
  'Select state or union territory': 'राज्य या केंद्र शासित प्रदेश चुनें',
  'Saved securely; leave blank to keep it': 'सुरक्षित रूप से सेव है; वही रखने के लिए खाली छोड़ें',
  'Your Aadhaar number is encrypted and never displayed. Enter a new number only if you need to replace it.': 'आपका आधार नंबर एन्क्रिप्ट किया गया है और कभी दिखाया नहीं जाता। इसे बदलना हो तभी नया नंबर दर्ज करें।',
  'Your number is encrypted before it is saved and is never displayed after saving.': 'आपका नंबर सेव करने से पहले एन्क्रिप्ट किया जाता है और सेव होने के बाद कभी नहीं दिखाया जाता।',
  'Upload one PDF containing both sides. Aadhaar documents are encrypted before storage.': 'दोनों तरफ़ वाला एक PDF अपलोड करें। आधार दस्तावेज़ स्टोरेज से पहले एन्क्रिप्ट किए जाते हैं।',
  'Complete': 'पूर्ण',
  'Incomplete': 'अधूरी',
  'Profile photo added': 'प्रोफ़ाइल फ़ोटो जोड़ी गई',
  'Profile photo selected': 'प्रोफ़ाइल फ़ोटो चुनी गई',
  'Profile photo needed': 'प्रोफ़ाइल फ़ोटो आवश्यक',
  'Change profile photo': 'प्रोफ़ाइल फ़ोटो बदलें',
  'JPEG, PNG, WebP or HEIC · up to 10 MB': 'JPEG, PNG, WebP या HEIC · अधिकतम 10 MB',
  'Your profile photo': 'आपकी प्रोफ़ाइल फ़ोटो',
  'PDF containing both sides uploaded': 'दोनों तरफ़ वाला PDF अपलोड किया गया',
  'Front and back images uploaded': 'आगे और पीछे की इमेज अपलोड की गईं',
  'Front image uploaded; add the back image': 'आगे की इमेज अपलोड है; पीछे की इमेज जोड़ें',
  'Back image uploaded; add the front image': 'पीछे की इमेज अपलोड है; आगे की इमेज जोड़ें',
  'Not uploaded': 'अपलोड नहीं किया गया',
  'Profile photo': 'प्रोफ़ाइल फ़ोटो',
  'Aadhaar PDF (both sides)': 'आधार PDF (दोनों तरफ़)',
  'Save profile': 'प्रोफ़ाइल सेव करें',
  'Loading payment settings…': 'भुगतान सेटिंग लोड हो रही हैं…',
  'Complete your partner profile': 'अपनी पार्टनर प्रोफ़ाइल पूरी करें',
  'Complete profile': 'प्रोफ़ाइल पूरी करें',
  'Profile reminder': 'प्रोफ़ाइल रिमाइंडर',
  'Approved': 'स्वीकृत',
  'Name': 'नाम',
  'Email': 'ईमेल',
  'Mobile': 'मोबाइल',
  'Account status': 'खाते की स्थिति',
  'Language': 'भाषा',
  'Choose the language for your partner dashboard.': 'अपने पार्टनर डैशबोर्ड की भाषा चुनें।',
  'English': 'अंग्रेज़ी',
  'Hindi': 'हिन्दी',
  'Your language preference is saved on this device.': 'आपकी भाषा प्राथमिकता इस डिवाइस पर सेव है।',
  'Your profile is incomplete. Contact Dhanvia support for help with this account status.': 'आपकी प्रोफ़ाइल अधूरी है। इस खाते की स्थिति में सहायता के लिए Dhanvia सपोर्ट से संपर्क करें।',
  'Customer details': 'ग्राहक विवरण',
  'Edit customer details': 'ग्राहक विवरण संपादित करें',
  'Update your referral and its loan application details.': 'अपने रेफ़रल और ऋण आवेदन का विवरण अपडेट करें।',
  'Enter the customer’s loan requirement and supporting details.': 'ग्राहक की ऋण आवश्यकता और संबंधित जानकारी दर्ज करें।',
  'Customer name': 'ग्राहक का नाम',
  'Full name': 'पूरा नाम',
  'Mobile number': 'मोबाइल नंबर',
  '10-digit number': '10 अंकों का नंबर',
  'Loan requirement': 'ऋण की आवश्यकता',
  'Loan amount': 'ऋण राशि',
  'City': 'शहर',
  'Loan details checklist': 'ऋण विवरण चेकलिस्ट',
  'Loan overview': 'ऋण की जानकारी',
  'Eligibility requirements': 'पात्रता आवश्यकताएँ',
  'Required documents checklist': 'आवश्यक दस्तावेज़ चेकलिस्ट',
  'Required documents': 'आवश्यक दस्तावेज़',
  'Aadhaar card': 'आधार कार्ड',
  'Upload both a PAN card and an Aadhaar card before submitting this lead.': 'लीड सबमिट करने से पहले PAN कार्ड और आधार कार्ड दोनों अपलोड करें।',
  'Name the PAN file “PAN card”. For Aadhaar, name the two photos “Aadhaar card front” and “Aadhaar card back”.': 'PAN फ़ाइल का नाम “PAN card” रखें। आधार की दोनों फ़ोटो का नाम “Aadhaar card front” और “Aadhaar card back” रखें।',
  'For Aadhaar, include both the front and back. Add two photos/images or one PDF containing both sides.': 'आधार के आगे और पीछे, दोनों तरफ़ शामिल करें। दोनों तरफ़ की दो फ़ोटो/इमेज जोड़ें या दोनों पेज वाला एक PDF अपलोड करें।',
  'PAN number': 'PAN नंबर',
  'Aadhaar number': 'आधार नंबर',
  'Enter a PAN number in a valid format, e.g. ABCDE1234F.': 'सही फ़ॉर्मेट में PAN नंबर दर्ज करें, जैसे ABCDE1234F।',
  'Enter a valid 12-digit Aadhaar number.': 'सही 12 अंकों का आधार नंबर दर्ज करें।',
  'PAN format looks valid': 'PAN का फ़ॉर्मेट सही है',
  'Aadhaar format looks valid': 'आधार का फ़ॉर्मेट सही है',
  'Numbers are checked locally for format only; they are not verified against official records, saved, or submitted.': 'नंबर केवल फ़ॉर्मेट के लिए इसी डिवाइस पर जाँचे जाते हैं; सरकारी रिकॉर्ड से सत्यापित, सेव या सबमिट नहीं किए जाते।',
  'Dismiss message': 'संदेश बंद करें',
  'Suggested document list': 'ज़रूरी दस्तावेज़ों की सूची',
  'Add a document': 'दस्तावेज़ जोड़ें',
  'Document name': 'दस्तावेज़ का नाम',
  'Add document': 'दस्तावेज़ जोड़ें',
  'Documents to upload': 'अपलोड किए जाने वाले दस्तावेज़',
  'Previously added documents': 'पहले से जोड़े गए दस्तावेज़',
  'Remove': 'हटाएँ',
  'Add a PDF or image, or take a photo. Maximum 8 files, 10 MB each.': 'PDF या इमेज जोड़ें, या फ़ोटो लें। अधिकतम 8 फ़ाइलें, प्रत्येक 10 MB तक।',
  'Enter a document name.': 'दस्तावेज़ का नाम दर्ज करें।',
  'Choose an image or PDF for this document.': 'इस दस्तावेज़ के लिए इमेज या PDF चुनें।',
  'Select an option': 'विकल्प चुनें',
  'Required': 'आवश्यक',
  'If required': 'यदि आवश्यक हो',
  'If requested': 'यदि अनुरोध किया जाए',
  'Choose image or PDF': 'इमेज या PDF चुनें',
  'Replace file': 'फ़ाइल बदलें',
  'Take photo': 'फ़ोटो लें',
  'Note for our team': 'हमारी टीम के लिए नोट',
  'Customer details are shared securely with the Dhanvia team.': 'ग्राहक का विवरण Dhanvia टीम के साथ सुरक्षित रूप से साझा किया जाता है।',
  'Save changes': 'बदलाव सेव करें',
  'Cancel edit': 'संपादन रद्द करें',
  'Submit lead': 'लीड भेजें',
  'Your referrals': 'आपके रेफ़रल',
  'total': 'कुल',
  'Loading your leads…': 'आपकी लीड लोड हो रही हैं…',
  'No referrals yet. Share a new lead to see it here.': 'अभी कोई रेफ़रल नहीं है। यहाँ देखने के लिए नई लीड साझा करें।',
  'Loading referral details…': 'रेफ़रल विवरण लोड हो रहा है…',
  'Referral not found': 'रेफ़रल नहीं मिला',
  'This referral is unavailable or no longer belongs to your active partner list.': 'यह रेफ़रल उपलब्ध नहीं है या अब आपकी सक्रिय पार्टनर सूची में नहीं है।',
  'Back to my leads': 'मेरी लीड पर वापस जाएँ',
  'Referral details': 'रेफ़रल विवरण',
  'Not provided': 'नहीं दिया गया',
  'Submitted': 'जमा किया गया',
  'Lead process': 'लीड प्रक्रिया',
  'Loan details': 'ऋण विवरण',
  'Loan type': 'ऋण का प्रकार',
  'Requested amount': 'अनुरोधित राशि',
  'Note for the Dhanvia team': 'Dhanvia टीम के लिए नोट',
  'Uploaded documents': 'अपलोड किए गए दस्तावेज़',
  'file': 'फ़ाइल',
  'files': 'फ़ाइलें',
  'attached to this referral': 'इस रेफ़रल से जुड़े',
  'No documents have been uploaded for this referral.': 'इस रेफ़रल के लिए कोई दस्तावेज़ अपलोड नहीं किया गया है।',
  'Document': 'दस्तावेज़',
  'File name': 'फ़ाइल का नाम',
  'Size': 'आकार',
  'Action': 'कार्रवाई',
  'File not available': 'फ़ाइल उपलब्ध नहीं है',
  'View file': 'फ़ाइल देखें',
  'Lead update history': 'लीड अपडेट इतिहास',
  'No status updates yet.': 'अभी कोई स्थिति अपडेट नहीं है।',
  'Edit referral': 'रेफ़रल संपादित करें',
  'Open WhatsApp': 'WhatsApp खोलें',
  'WhatsApp link unavailable': 'WhatsApp लिंक उपलब्ध नहीं है',
  'View full details': 'पूरा विवरण देखें',
  'Edit lead details': 'लीड विवरण संपादित करें',
  'Withdraw referral': 'रेफ़रल वापस लें',
  'Available only before admin verification': 'केवल एडमिन सत्यापन से पहले उपलब्ध',
  'Lead progress': 'लीड की प्रगति',
  'Files': 'फ़ाइलें',
  'Actions': 'कार्रवाई',
  'Loan successfully disbursed': 'ऋण सफलतापूर्वक वितरित',
  'Loan in process': 'ऋण प्रक्रिया में',
  'Verification pending': 'सत्यापन लंबित',
  'Verification confirmed': 'सत्यापन की पुष्टि हुई',
  'Commission earned': 'कमीशन अर्जित',
  'Pending admin approval': 'एडमिन स्वीकृति लंबित',
  'Add payment details': 'भुगतान विवरण जोड़ें',
  'Approved · ready for payout': 'स्वीकृत · भुगतान के लिए तैयार',
  'Paid': 'भुगतान किया गया',
  'Rejected': 'अस्वीकृत',
  'Quick actions': 'त्वरित कार्रवाई',
  'View referrals': 'रेफ़रल देखें',
  'Completed referrals': 'पूरे हुए रेफ़रल',
  'Follow the latest stage and status for each lead you submitted.': 'आपके द्वारा भेजी गई हर लीड की नवीनतम स्थिति देखें।',
  'Signed in as': 'लॉग इन हैं',
  'Status': 'स्थिति',
  'Progress': 'प्रगति',
  'Edit': 'संपादित करें',
  'Withdraw': 'वापस लें',
  'Contact': 'संपर्क करें',
  'on WhatsApp': 'WhatsApp पर',
  'Referral progress': 'रेफ़रल की प्रगति',
  'Verify': 'सत्यापित करें',
  'Verified': 'सत्यापित',
  'Processing': 'प्रक्रिया में',
  'Disbursed': 'वितरित',
  'Commission': 'कमीशन',
  'Lead': 'लीड',
  'Loan': 'ऋण',
  'Reason': 'कारण',
  'Payment reference': 'भुगतान संदर्भ',
  'Based on property value and eligibility': 'संपत्ति के मूल्य और पात्रता पर आधारित',
  'Based on turnover, profit and lender': 'टर्नओवर, लाभ और ऋणदाता पर आधारित',
  'Based on income and lender': 'आय और ऋणदाता पर आधारित',
  'Customer’s city': 'ग्राहक का शहर',
  'Unsecured personal loan; collateral is usually not required.': 'असुरक्षित व्यक्तिगत ऋण; आमतौर पर संपार्श्विक की आवश्यकता नहीं होती।',
  'Secured loan; the financed property is the collateral. Co-applicants may be allowed.': 'सुरक्षित ऋण; वित्तपोषित संपत्ति संपार्श्विक होती है। सह-आवेदक की अनुमति हो सकती है।',
  'Secured or unsecured loan; eligibility depends on the business and lender.': 'सुरक्षित या असुरक्षित ऋण; पात्रता व्यवसाय और ऋणदाता पर निर्भर करती है।',
  'Loan purpose': 'ऋण का उद्देश्य',
  'Loan tenure': 'ऋण अवधि',
  'Interest rate': 'ब्याज दर',
  'Applicant type': 'आवेदक का प्रकार',
  'Applicant age': 'आवेदक की आयु',
  'Monthly income': 'मासिक आय',
  'CIBIL score': 'CIBIL स्कोर',
  'Job experience': 'कार्य अनुभव',
  'Business vintage': 'व्यवसाय की अवधि',
  'Bank statement period': 'बैंक स्टेटमेंट अवधि',
  'Existing EMI': 'मौजूदा EMI',
  'Income stability': 'आय की स्थिरता',
  'Minimum 21; maximum generally 60–65 years': 'न्यूनतम 21; अधिकतम आमतौर पर 60–65 वर्ष',
  'Generally ₹15,000–₹25,000+': 'आमतौर पर ₹15,000–₹25,000+',
  '700+ preferred': '700+ बेहतर',
  'Generally 6–12 months': 'आमतौर पर 6–12 महीने',
  'Generally 2–3 years (self-employed)': 'आमतौर पर 2–3 वर्ष (स्वरोज़गार)',
  'Last 3–6 months': 'पिछले 3–6 महीने',
  'Should be within repayment capacity': 'भुगतान क्षमता के भीतर होना चाहिए',
  'Generally 1–5 years': 'आमतौर पर 1–5 वर्ष',
  'Depends on bank/NBFC and customer profile': 'बैंक/NBFC और ग्राहक प्रोफ़ाइल पर निर्भर',
  'Salaried': 'वेतनभोगी',
  'Self-employed': 'स्वरोज़गार',
  'Medical': 'चिकित्सा',
  'Wedding': 'विवाह',
  'Travel': 'यात्रा',
  'Education': 'शिक्षा',
  'Debt Consolidation': 'ऋण समेकन',
  'Personal Expenses': 'व्यक्तिगत खर्च',
  'Usually required': 'आमतौर पर आवश्यक',
  'If applicable': 'यदि लागू हो',
  'Last 2–3 years ITR': 'पिछले 2–3 वर्षों का ITR',
  'PAN card': 'PAN कार्ड',
  'Aadhaar card / KYC ID': 'आधार कार्ड / KYC ID',
  'Passport-size photograph': 'पासपोर्ट आकार का फ़ोटो',
  'Address proof': 'पते का प्रमाण',
  'Last 3–6 months salary slips': 'पिछले 3–6 महीनों की वेतन पर्ची',
  'Last 6 months bank statement': 'पिछले 6 महीनों का बैंक स्टेटमेंट',
  'Last 6–12 months bank statement': 'पिछले 6–12 महीनों का बैंक स्टेटमेंट',
  'Form 16': 'फ़ॉर्म 16',
  'Employment proof': 'रोज़गार का प्रमाण',
  'Business registration proof': 'व्यवसाय पंजीकरण प्रमाण',
  'GST certificate': 'GST प्रमाणपत्र',
  'Balance sheet & P&L': 'बैलेंस शीट और लाभ-हानि विवरण',
  'New Property': 'नई संपत्ति',
  'Resale Property': 'पुनर्विक्रय संपत्ति',
  'Construction': 'निर्माण',
  'Plot Purchase': 'प्लॉट खरीद',
  'Renovation': 'नवीनीकरण',
  'Co-applicant': 'सह-आवेदक',
  'Yes': 'हाँ',
  'No': 'नहीं',
  'Down payment': 'डाउन पेमेंट',
  'Business constitution': 'व्यवसाय का स्वरूप',
  'Stable, verifiable income': 'स्थिर, सत्यापन योग्य आय',
  'Enter monthly income': 'मासिक आय दर्ज करें',
  'Property verification': 'संपत्ति सत्यापन',
  'Legal and technical verification required': 'कानूनी और तकनीकी सत्यापन आवश्यक',
  'Business Expansion': 'व्यवसाय विस्तार',
  'Working Capital': 'कार्यशील पूंजी',
  'Machinery': 'मशीनरी',
  'Inventory': 'इन्वेंटरी',
  'Office Expansion': 'कार्यालय विस्तार',
  'Secured': 'सुरक्षित',
  'Unsecured': 'असुरक्षित',
  'Proprietorship': 'एकल स्वामित्व',
  'Partnership': 'साझेदारी',
  'LLP': 'LLP',
  'Private Limited Company': 'प्राइवेट लिमिटेड कंपनी',
  'Annual turnover': 'वार्षिक टर्नओवर',
  'Annual profit': 'वार्षिक लाभ',
  'GST registration': 'GST पंजीकरण',
  'Registered': 'पंजीकृत',
  'Not registered': 'पंजीकृत नहीं',
  'Not applicable': 'लागू नहीं',
  'Business registration': 'व्यवसाय पंजीकरण',
  'Business banking': 'व्यवसाय बैंकिंग',
  'Business stability': 'व्यवसाय स्थिरता',
  'Applicant PAN card': 'आवेदक का PAN कार्ड',
  'Applicant Aadhaar / KYC ID': 'आवेदक का आधार / KYC ID',
  'Business PAN card': 'व्यवसाय का PAN कार्ड',
  'Business address proof': 'व्यवसाय के पते का प्रमाण',
  'GST registration certificate': 'GST पंजीकरण प्रमाणपत्र',
  'GST returns': 'GST रिटर्न',
  'Udyam registration certificate': 'उद्यम पंजीकरण प्रमाणपत्र',
  'Last 6–12 months bank statements': 'पिछले 6–12 महीनों के बैंक स्टेटमेंट',
  'Balance sheet': 'बैलेंस शीट',
  'Profit & loss statement': 'लाभ-हानि विवरण',
  'Business registration certificate': 'व्यवसाय पंजीकरण प्रमाणपत्र',
  'Project report': 'परियोजना रिपोर्ट',
  'Machinery quotation': 'मशीनरी कोटेशन',
  'Stock statement': 'स्टॉक स्टेटमेंट',
  'Property documents': 'संपत्ति दस्तावेज़',
  'Business and applicant documents': 'व्यवसाय और आवेदक के दस्तावेज़',
  'Business constitution documents': 'व्यवसाय के स्वरूप के दस्तावेज़',
  'Agreement for sale': 'बिक्री अनुबंध',
  'Sale deed / title deed': 'विक्रय विलेख / टाइटल डीड',
  'Previous chain of ownership': 'पिछले स्वामित्व का क्रम',
  'Property allotment letter': 'संपत्ति आवंटन पत्र',
  'Approved building plan': 'स्वीकृत भवन योजना',
  'Property tax receipt': 'संपत्ति कर रसीद',
  'Encumbrance certificate': 'भार प्रमाणपत्र',
  'RERA registration details': 'RERA पंजीकरण विवरण',
  'Builder NOC': 'बिल्डर NOC',
  'Construction estimate': 'निर्माण अनुमान',
  'Property ownership documents': 'संपत्ति स्वामित्व दस्तावेज़',
  'Property valuation report': 'संपत्ति मूल्यांकन रिपोर्ट',
  'Shop Act / trade licence / business proof': 'शॉप एक्ट / व्यापार लाइसेंस / व्यवसाय प्रमाण',
  'Partnership deed and firm PAN': 'साझेदारी विलेख और फर्म PAN',
  'Certificate of incorporation, LLP agreement and LLP PAN': 'निगमन प्रमाणपत्र, LLP समझौता और LLP PAN',
  'Certificate of incorporation, MOA, AOA and company PAN': 'निगमन प्रमाणपत्र, MOA, AOA और कंपनी PAN',
  'Director KYC and board resolution': 'निदेशक KYC और बोर्ड प्रस्ताव',
  'Added': 'जोड़ा गया',
  'Enter': 'दर्ज करें',
  'Select an applicant type in the loan details checklist to see the matching document list.': 'संबंधित दस्तावेज़ सूची देखने के लिए ऋण विवरण चेकलिस्ट में आवेदक का प्रकार चुनें।',
  'Select a business constitution in the loan details checklist to see its required documents.': 'आवश्यक दस्तावेज़ देखने के लिए ऋण विवरण चेकलिस्ट में व्यवसाय का स्वरूप चुनें।',
  'Depends on lender and business profile': 'ऋणदाता और व्यवसाय प्रोफ़ाइल पर निर्भर',
  'Generally 1–7 years': 'आमतौर पर 1–7 वर्ष',
  'May or may not be required': 'आवश्यक हो भी सकता है और नहीं भी',
  'Generally 21+; age at maturity usually 60–70 years': 'आमतौर पर 21+; परिपक्वता पर आयु आमतौर पर 60–70 वर्ष',
  '700–750+ preferred': '700–750+ बेहतर',
  'Generally 1–2 years preferred': 'आमतौर पर 1–2 वर्ष बेहतर',
  'Generally 2–3 years preferred': 'आमतौर पर 2–3 वर्ष बेहतर',
  'ITR coverage': 'ITR अवधि',
  'Generally 2–3 years for self-employed': 'स्वरोज़गार के लिए आमतौर पर 2–3 वर्ष',
  'Required as applicable': 'लागू होने पर आवश्यक',
  'If registered / requested': 'पंजीकृत होने पर / अनुरोध पर',
  'Required for this constitution': 'इस व्यवसाय स्वरूप के लिए आवश्यक',
  'For builder properties': 'बिल्डर संपत्ति के लिए',
  'For construction loan': 'निर्माण ऋण के लिए',
  'Lender verification': 'ऋणदाता सत्यापन',
  'For machinery loan': 'मशीनरी ऋण के लिए',
  'For secured business loan': 'सुरक्षित व्यवसाय ऋण के लिए',
  'Personal Loan': 'व्यक्तिगत ऋण',
  'Home Loan': 'होम लोन',
  'Business Loan': 'व्यवसाय ऋण',
  'Generally up to 20–30 years': 'आमतौर पर 20–30 वर्ष तक',
  'Depends on bank/NBFC and applicant profile': 'बैंक/NBFC और आवेदक की प्रोफ़ाइल पर निर्भर',
  'Generally 10–25% or more': 'आमतौर पर 10–25% या अधिक',
  'Generally 21–65 years': 'आमतौर पर 21–65 वर्ष',
  'Depends on loan amount and lender': 'ऋण राशि और ऋणदाता पर निर्भर',
  'Stable profitability preferred': 'स्थिर लाभप्रदता बेहतर',
  'Generally 2–3 years': 'आमतौर पर 2–3 वर्ष',
  'Active business bank account': 'सक्रिय व्यवसाय बैंक खाता',
  'Collateral': 'संपार्श्विक',
  'Form 16 (1–2 years)': 'फ़ॉर्म 16 (1–2 वर्ष)',
  'Existing loan statement': 'मौजूदा ऋण विवरण',
  'Required, as applicable': 'लागू होने पर आवश्यक',
  'As applicable': 'लागू होने पर',
  'New': 'नई',
  'Not proceeding': 'आगे नहीं बढ़ रहा',
  'Enter value': 'विवरण दर्ज करें',
  'You have': 'आपके पास',
  'updates': 'अपडेट',
  'unread updates': 'अपठित अपडेट',
  'Commission information': 'कमीशन की जानकारी',
  'Customer\'s city': 'ग्राहक का शहर',
  'Anything helpful about this customer\'s requirement…': 'ग्राहक की आवश्यकता के बारे में कोई उपयोगी जानकारी…',
  'Add an image or PDF for each selected document, or uncheck documents you do not have yet.': 'हर चुने गए दस्तावेज़ के लिए इमेज या PDF जोड़ें, या जो दस्तावेज़ उपलब्ध नहीं हैं उन्हें अनचेक करें।',
  'Each document must be smaller than 10 MB.': 'हर दस्तावेज़ 10 MB से छोटा होना चाहिए।',
  'You can upload up to 8 documents per lead.': 'हर लीड के लिए अधिकतम 8 दस्तावेज़ अपलोड कर सकते हैं।',
  'Enter a valid 10-digit Indian mobile number for the lead.': 'लीड के लिए मान्य 10 अंकों का भारतीय मोबाइल नंबर दर्ज करें।',
  'Enter your full name.': 'अपना पूरा नाम दर्ज करें।',
  'Enter a valid 10-digit Indian mobile number.': 'मान्य 10 अंकों का भारतीय मोबाइल नंबर दर्ज करें।',
  'Choose your state or union territory.': 'अपना राज्य या केंद्र शासित प्रदेश चुनें।',
  'Enter your district.': 'अपना जिला दर्ज करें।',
  'Customer email': 'ग्राहक का ईमेल',
  'Share your loan requirement': 'अपनी ऋण आवश्यकता साझा करें',
  'Operational policy · Last reviewed 10 December 2026 · Policy text: English': 'कार्य संचालन नीति · अंतिम समीक्षा: 10 दिसंबर 2026 · नीति की भाषा: हिंदी',
  '1. Scope and application': '1. दायरा और लागू होना',
  'These Partner Program Terms & Conditions explain how Dhanvia partner referrals are submitted, reviewed, tracked, and considered for commission. They apply to use of the partner portal and should be read with any separate written partner agreement. Applicable law and any signed agreement take precedence where they conflict with this portal policy.': 'पार्टनर कार्यक्रम के ये नियम और शर्तें बताती हैं कि Dhanvia के पार्टनर रेफ़रल कैसे जमा, समीक्षा और ट्रैक किए जाते हैं तथा कमीशन के लिए कैसे विचार किए जाते हैं। ये पार्टनर पोर्टल के उपयोग पर लागू होते हैं और इन्हें किसी अलग लिखित पार्टनर समझौते के साथ पढ़ा जाना चाहिए। इस पोर्टल नीति से कोई टकराव होने पर लागू कानून और हस्ताक्षरित समझौते को प्राथमिकता मिलेगी।',
  'The policy describes the current portal process; it is not a promise that a lender will accept, approve, price, or disburse any loan.': 'यह नीति पोर्टल की वर्तमान प्रक्रिया बताती है; यह इस बात का वादा नहीं है कि कोई ऋणदाता किसी ऋण को स्वीकार, स्वीकृत या वितरित करेगा अथवा उसकी कोई निश्चित दर तय करेगा।',
  '2. Partner account and lead-submission access': '2. पार्टनर खाता और लीड जमा करने की पात्रता',
  'Partner accounts are subject to Dhanvia review. An account marked pending or rejected cannot submit new referrals. Before submitting a first new lead, an approved partner must complete their name, mobile number, state and district, verified Gmail account, Aadhaar number, profile photo, and an Aadhaar PDF containing both sides.': 'पार्टनर खाते Dhanvia की समीक्षा के अधीन हैं। लंबित या अस्वीकृत खाते से नए रेफ़रल जमा नहीं किए जा सकते। पहली नई लीड जमा करने से पहले, स्वीकृत पार्टनर को अपना नाम, मोबाइल नंबर, राज्य और जिला, सत्यापित Gmail खाता, आधार नंबर, प्रोफ़ाइल फ़ोटो और दोनों तरफ़ वाला आधार PDF पूरा करना होगा।',
  'Bank or payout details are optional when submitting leads. They can be added securely in Earnings, but must be on file before an approved commission can be prepared for payout.': 'लीड जमा करते समय बैंक या भुगतान विवरण देना वैकल्पिक है। इन्हें Earnings अनुभाग में सुरक्षित रूप से जोड़ा जा सकता है, लेकिन स्वीकृत कमीशन का भुगतान तैयार करने से पहले ये विवरण देना आवश्यक है।',
  'Keep your name, email, phone number, and account details accurate and current.': 'अपना नाम, ईमेल, फ़ोन नंबर और खाता विवरण सही और अपडेट रखें।',
  'Do not share your sign-in code or account access with another person. Sign out on shared devices and report suspected unauthorized access through an official Dhanvia channel.': 'अपना साइन-इन कोड या खाते का एक्सेस किसी अन्य व्यक्ति के साथ साझा न करें। साझा डिवाइस पर काम पूरा होने पर साइन आउट करें और अनधिकृत एक्सेस का संदेह होने पर Dhanvia के आधिकारिक माध्यम से सूचित करें।',
  '3. Customer permission and referral accuracy': '3. ग्राहक की अनुमति और रेफ़रल की सटीकता',
  'Before entering a customer referral, obtain the customer’s informed permission to share their contact, financial, loan, and supporting-document information with Dhanvia and the relevant service or lending parties for referral handling and loan assessment.': 'ग्राहक का रेफ़रल दर्ज करने से पहले, रेफ़रल संभालने और ऋण का आकलन करने के लिए ग्राहक की संपर्क, वित्तीय, ऋण और सहायक दस्तावेज़ों की जानकारी Dhanvia तथा संबंधित सेवा या ऋण देने वाली संस्थाओं के साथ साझा करने की उनकी सूचित सहमति लें।',
  'Submit information that is complete and accurate to the best of your knowledge. Correct errors promptly through the portal when editing is available. Check My Leads before creating another referral for the same customer and requirement.': 'अपनी जानकारी के अनुसार पूरी और सही जानकारी जमा करें। पोर्टल में संपादन उपलब्ध होने पर गलतियों को तुरंत सुधारें। एक ही ग्राहक और आवश्यकता के लिए दोबारा रेफ़रल बनाने से पहले My Leads देखें।',
  'Never forge, alter, conceal, or knowingly submit misleading information or documents.': 'कभी भी जानकारी या दस्तावेज़ जाली न बनाएँ, उनमें बदलाव न करें, कुछ छिपाएँ नहीं और जानबूझकर भ्रामक जानकारी या दस्तावेज़ जमा न करें।',
  'Do not submit passwords, one-time codes, PINs, card security codes, or online-banking credentials. Do not put sensitive identity or account numbers in free-text notes unless the form specifically requests them.': 'पासवर्ड, वन-टाइम कोड, PIN, कार्ड सुरक्षा कोड या ऑनलाइन बैंकिंग लॉगिन विवरण जमा न करें। जब तक फ़ॉर्म विशेष रूप से न माँगे, स्वतंत्र टेक्स्ट नोट में संवेदनशील पहचान या खाता नंबर न लिखें।',
  'Do not reuse, sell, publish, or disclose customer information for unrelated purposes.': 'ग्राहक की जानकारी का असंबंधित उद्देश्यों के लिए दोबारा उपयोग, बिक्री, प्रकाशन या खुलासा न करें।',
  '4. Loan-specific information and documents': '4. ऋण के प्रकार के अनुसार जानकारी और दस्तावेज़',
  'Choose the correct loan type and complete the questions shown in that lead form. The portal checklist and any current lender instructions determine which supporting documents are requested; requirements can vary by lender, applicant, location, and product.': 'ऋण का सही प्रकार चुनें और संबंधित लीड फ़ॉर्म में दिए गए प्रश्न पूरे करें। कौन से सहायक दस्तावेज़ चाहिए, यह पोर्टल की चेकलिस्ट और ऋणदाता के मौजूदा निर्देशों पर निर्भर करता है। आवश्यकताएँ ऋणदाता, आवेदक, स्थान और उत्पाद के अनुसार अलग हो सकती हैं।',
  'Home loan: provide the requested amount and tenure, property location and status, applicant income and employment or business details, and existing monthly obligations. Property documents may be requested during assessment.': 'होम लोन: माँगी गई ऋण राशि और अवधि, संपत्ति का स्थान और स्थिति, आवेदक की आय और नौकरी या व्यवसाय का विवरण तथा मौजूदा मासिक देनदारियाँ दें। आकलन के दौरान संपत्ति के दस्तावेज़ माँगे जा सकते हैं।',
  'Personal loan: provide the requested amount and purpose, income, employment or business details, work experience where requested, and existing monthly obligations.': 'पर्सनल लोन: माँगी गई राशि और उद्देश्य, आय, नौकरी या व्यवसाय का विवरण, जहाँ माँगा जाए वहाँ कार्य अनुभव और मौजूदा मासिक देनदारियाँ दें।',
  'Business loan: provide the requested amount and purpose, business type and sector, time in operation, turnover or revenue, profitability, and existing obligations where requested.': 'बिज़नेस लोन: माँगी गई राशि और उद्देश्य, व्यवसाय का प्रकार और क्षेत्र, व्यवसाय की अवधि, टर्नओवर या राजस्व, लाभप्रदता और जहाँ माँगा जाए वहाँ मौजूदा देनदारियों का विवरण दें।',
  'Upload clear documents only with the customer’s permission. Dhanvia or a lender may request clarification or additional documents; an uploaded checklist does not guarantee that an application is complete or eligible.': 'स्पष्ट दस्तावेज़ केवल ग्राहक की अनुमति से अपलोड करें। Dhanvia या ऋणदाता स्पष्टीकरण या अतिरिक्त दस्तावेज़ माँग सकता है। दस्तावेज़ अपलोड कर देने से आवेदन पूरा या पात्र होने की गारंटी नहीं मिलती।',
  '5. Referral review and status tracking': '5. रेफ़रल की समीक्षा और स्थिति ट्रैक करना',
  'After submission, the referral enters verification and eligibility review. Its status may progress through verification, loan processing, disbursement, and commission updates. Use My Leads and Notifications for the latest recorded information and respond to clarification requests promptly.': 'जमा करने के बाद रेफ़रल सत्यापन और पात्रता समीक्षा में जाता है। इसकी स्थिति सत्यापन, ऋण प्रक्रिया, राशि वितरण और कमीशन अपडेट के चरणों से गुजर सकती है। नवीनतम दर्ज जानकारी के लिए मेरी लीड और सूचनाएँ देखें तथा स्पष्टीकरण के अनुरोधों का समय पर जवाब दें।',
  'Submitting a lead is not the same as lender acceptance, loan sanction, or disbursement. Review times vary, and no processing or disbursement timeline is guaranteed. A referral may be returned for clarification or may not proceed.': 'लीड जमा करना ऋणदाता द्वारा उसे स्वीकार करने, ऋण मंज़ूर करने या राशि वितरित करने के समान नहीं है। समीक्षा में लगने वाला समय अलग-अलग हो सकता है और प्रक्रिया या राशि वितरण की कोई समय-सीमा सुनिश्चित नहीं है। स्पष्टीकरण के लिए रेफ़रल लौटाया जा सकता है या उस पर आगे कार्रवाई नहीं हो सकती।',
  'Withdrawal is available only while a referral is still untouched and the portal permits it. Once verification or processing has started, contact Dhanvia support rather than submitting a duplicate referral.': 'रेफ़रल वापस लेने का विकल्प केवल तभी उपलब्ध है जब उस पर अभी काम शुरू न हुआ हो और पोर्टल इसकी अनुमति दे। सत्यापन या प्रक्रिया शुरू होने के बाद डुप्लिकेट रेफ़रल जमा करने के बजाय Dhanvia सहायता से संपर्क करें।',
  '6. Loan rates, offers, and estimates': '6. ऋण दरें, ऑफ़र और अनुमान',
  'Any rate shown in Offers, including the displayed business-loan starting rate of 10.75%, is indicative and subject to the applicable offer terms, availability, applicant eligibility, credit assessment, loan amount, tenure, and the lender’s final decision. The lender’s written offer and loan documents determine the actual rate, fees, charges, and repayment terms.': 'Offers में दिखाई गई कोई भी दर, जिसमें बिज़नेस लोन की 10.75% से शुरू होने वाली दर भी शामिल है, केवल सांकेतिक है। यह लागू ऑफ़र की शर्तों, उपलब्धता, आवेदक की पात्रता, क्रेडिट आकलन, ऋण राशि, अवधि और ऋणदाता के अंतिम निर्णय पर निर्भर करती है। वास्तविक दर, शुल्क और पुनर्भुगतान की शर्तें ऋणदाता के लिखित ऑफ़र और ऋण दस्तावेज़ों से तय होंगी।',
  'The loan calculator and eligibility checker are planning tools based on the information and assumptions entered. Their results are estimates only; they are not a lender decision, pre-approval, sanction, or guarantee of a particular rate or amount.': 'लोन कैलकुलेटर और पात्रता जाँचक में दर्ज जानकारी और मान्यताओं के आधार पर अनुमान देते हैं। इनके नतीजे केवल अनुमान हैं; ये ऋणदाता का निर्णय, पूर्व-स्वीकृति, मंज़ूरी या किसी निश्चित दर अथवा राशि की गारंटी नहीं हैं।',
  'Do not promise a customer approval, disbursement date, interest rate, fee, or other lender term. Refer the customer to the official written terms for confirmation. Do not collect a fee in Dhanvia’s name unless you have specific written authorization.': 'ग्राहक को ऋण स्वीकृति, राशि वितरण की तारीख, ब्याज दर, शुल्क या ऋणदाता की किसी अन्य शर्त का वादा न करें। पुष्टि के लिए ग्राहक को आधिकारिक लिखित शर्तें देखने को कहें। विशेष लिखित अनुमति के बिना Dhanvia के नाम पर कोई शुल्क न लें।',
  '7. Commission eligibility and calculation': '7. कमीशन की पात्रता और गणना',
  'The current partner commission rate is 3% of the loan amount that Dhanvia verifies as actually disbursed for an eligible partner referral. A lead must be marked completed, and an authorized Dhanvia admin must record and verify the disbursed amount before a commission record is created.': 'वर्तमान पार्टनर कमीशन दर, पात्र पार्टनर रेफ़रल के लिए Dhanvia द्वारा वास्तव में वितरित और सत्यापित ऋण राशि का 3% है। लीड को पूरा चिह्नित करना होगा और कमीशन रिकॉर्ड बनने से पहले अधिकृत Dhanvia एडमिन को वितरित राशि दर्ज और सत्यापित करनी होगी।',
  'A submitted lead, eligibility estimate, lender approval, or sanctioned amount alone does not earn commission. No commission is calculated on amounts that have not been disbursed and verified. Commission is calculated from the verified disbursed amount recorded for that referral and rounded to the nearest paise.': 'केवल लीड जमा करने, पात्रता का अनुमान मिलने, ऋणदाता की स्वीकृति या मंज़ूर राशि से कमीशन नहीं मिलता। जो राशि वितरित और सत्यापित नहीं हुई है, उस पर कमीशन की गणना नहीं होती। कमीशन उस रेफ़रल के लिए दर्ज सत्यापित वितरित राशि पर निकाला जाता है और निकटतम पैसे तक पूर्णांकित किया जाता है।',
  'Example: if the verified disbursed amount is ₹10,00,000, 3% is ₹30,000, subject to admin review and approval.': 'उदाहरण: यदि सत्यापित वितरित राशि ₹10,00,000 है, तो 3% कमीशन ₹30,000 होगा। यह एडमिन की समीक्षा और स्वीकृति के अधीन है।',
  '8. Commission review, payout, and tax': '8. कमीशन समीक्षा, भुगतान और कर',
  'A calculated commission first appears as pending admin approval. Dhanvia may approve it or reject it with a recorded reason. After approval, its status will show whether payout details are still needed, it is ready for payout, or payment has been recorded. A commission is not paid merely because it appears as earned or approved.': 'गणना किया गया कमीशन पहले एडमिन की स्वीकृति के लिए लंबित दिखता है। Dhanvia इसे स्वीकृत कर सकता है या दर्ज कारण के साथ अस्वीकार कर सकता है। स्वीकृति के बाद स्थिति बताएगी कि भुगतान विवरण देना बाकी है, कमीशन भुगतान के लिए तैयार है या भुगतान दर्ज हो चुका है। केवल कमीशन अर्जित या स्वीकृत दिखने से उसका भुगतान नहीं होता।',
  'Payout details are securely stored and are not required to submit a lead. If details are missing after approval, add accurate bank details in Earnings so the commission can be prepared for payout. Payout timing depends on review and payment processing; the portal does not promise a fixed payment date. Check Earnings for the recorded status and reference.': 'भुगतान विवरण सुरक्षित रूप से रखे जाते हैं और लीड जमा करने के लिए आवश्यक नहीं हैं। स्वीकृति के बाद विवरण उपलब्ध न हों, तो कमीशन का भुगतान तैयार करने के लिए कमाई अनुभाग में सही बैंक विवरण जोड़ें। भुगतान का समय समीक्षा और भुगतान प्रक्रिया पर निर्भर करता है; पोर्टल किसी निश्चित भुगतान तारीख का वादा नहीं करता। दर्ज स्थिति और संदर्भ कमाई अनुभाग में देखें।',
  'You are responsible for your applicable tax reporting and obligations. Any required tax documentation or statutory treatment is subject to applicable law; consult a qualified tax professional about your circumstances.': 'लागू कर रिपोर्टिंग और कर संबंधी दायित्वों की ज़िम्मेदारी आपकी है। आवश्यक कर दस्तावेज़ या वैधानिक प्रक्रिया लागू कानून के अधीन होगी। अपनी स्थिति के लिए योग्य कर विशेषज्ञ से सलाह लें।',
  '9. Privacy and account security': '9. गोपनीयता और खाता सुरक्षा',
  'Use customer information only to handle the referral and related loan process, and only as permitted by the customer and applicable law. Keep documents and account details confidential, use the authorized portal for uploads, and do not retain extra copies longer than needed for the referral.': 'ग्राहक की जानकारी का उपयोग केवल रेफ़रल और उससे जुड़ी ऋण प्रक्रिया के लिए तथा ग्राहक की अनुमति और लागू कानून के अनुसार करें। दस्तावेज़ों और खाते के विवरण को गोपनीय रखें, अपलोड के लिए अधिकृत पोर्टल का उपयोग करें और रेफ़रल के लिए आवश्यक अवधि से अधिक अतिरिक्त प्रतियाँ अपने पास न रखें।',
  'Partner Aadhaar numbers are encrypted when stored and are not displayed in the portal. Do not send Aadhaar numbers or documents in ordinary support messages.': 'पार्टनर के आधार नंबर स्टोरेज के समय एन्क्रिप्ट किए जाते हैं और पोर्टल में दिखाए नहीं जाते। सामान्य सहायता संदेशों में आधार नंबर या दस्तावेज़ न भेजें।',
  'Notify Dhanvia through an official channel if you suspect customer data or your partner account has been exposed. Do not send Aadhaar, bank, or other sensitive documents through an unapproved channel.': 'ग्राहक का डेटा या आपका पार्टनर खाता उजागर होने का संदेह हो, तो Dhanvia को आधिकारिक माध्यम से सूचित करें। आधार, बैंक या अन्य संवेदनशील दस्तावेज़ किसी अनधिकृत माध्यम से न भेजें।',
  '10. Fair conduct and prohibited activity': '10. निष्पक्ष आचरण और निषिद्ध गतिविधियाँ',
  'Partners must communicate honestly, treat customers fairly, follow applicable laws and lender instructions, and make clear that final lending decisions belong to the lender. Do not impersonate Dhanvia or a lender, use unauthorized branding, pressure a customer, fabricate documents, or misrepresent the status or terms of a loan.': 'पार्टनर ईमानदारी से संवाद करें, ग्राहकों के साथ निष्पक्ष व्यवहार करें, लागू कानूनों और ऋणदाता के निर्देशों का पालन करें तथा स्पष्ट करें कि ऋण का अंतिम निर्णय ऋणदाता का होता है। Dhanvia या ऋणदाता का रूप न धारण करें, बिना अनुमति उनके ब्रांड का उपयोग न करें, ग्राहक पर दबाव न डालें, दस्तावेज़ न गढ़ें और ऋण की स्थिति या शर्तों को गलत तरीके से प्रस्तुत न करें।',
  'Dhanvia may review referrals and program activity, request supporting information, and take action permitted by the partner agreement and applicable law where information is misleading, consent is missing, or the portal is misused.': 'जहाँ जानकारी भ्रामक हो, सहमति न ली गई हो या पोर्टल का दुरुपयोग हुआ हो, वहाँ Dhanvia रेफ़रल और कार्यक्रम गतिविधियों की समीक्षा कर सकता है, सहायक जानकारी माँग सकता है तथा पार्टनर समझौते और लागू कानून के अनुसार कार्रवाई कर सकता है।',
  '11. Questions and policy updates': '11. प्रश्न और नीति में अपडेट',
  'For a referral or commission question, contact Dhanvia through an official support channel and include the referral ID. Do not include sensitive identity or banking details in an ordinary support message.': 'रेफ़रल या कमीशन से जुड़े प्रश्न के लिए आधिकारिक सहायता माध्यम से Dhanvia से संपर्क करें और रेफ़रल ID शामिल करें। सामान्य सहायता संदेश में संवेदनशील पहचान या बैंक विवरण शामिल न करें।',
  'Dhanvia may update this policy. The latest version and review date will be shown in Settings. If you have a separate signed partner agreement, review it alongside this policy.': 'Dhanvia इस नीति को अपडेट कर सकता है। इसका नवीनतम संस्करण और समीक्षा की तारीख सेटिंग्स में दिखाई जाएगी। यदि आपका अलग हस्ताक्षरित पार्टनर समझौता है, तो इस नीति के साथ उसकी भी समीक्षा करें।',
  'Contact Dhanvia': 'Dhanvia से संपर्क करें',
  'For questions about referrals or commissions, contact our partner support team.': 'रेफ़रल या कमीशन से जुड़े प्रश्नों के लिए हमारी पार्टनर सहायता टीम से संपर्क करें।',
  'WhatsApp': 'व्हाट्सऐप',
  'The support Gmail address has not been confirmed yet. Please use WhatsApp for now.': 'सहायता के लिए Gmail पता अभी पुष्टि नहीं हुआ है। फ़िलहाल व्हाट्सऐप से संपर्क करें।',
  'This portal policy is general operational information and does not replace a separate signed partner agreement or applicable law.': 'यह पोर्टल नीति सामान्य संचालन संबंधी जानकारी है और किसी अलग हस्ताक्षरित पार्टनर समझौते या लागू कानून का स्थान नहीं लेती।',
  'Google sign-in could not be completed. Please refresh the page and try again. If the problem continues, contact Dhanvia support.': 'Google से साइन-इन पूरा नहीं हो सका। कृपया पेज रीफ़्रेश करके फिर कोशिश करें। समस्या बनी रहे तो Dhanvia सहायता से संपर्क करें।',
  'Google sign-in is not available on this website yet. Please try again later or contact Dhanvia support.': 'इस वेबसाइट पर Google से साइन-इन अभी उपलब्ध नहीं है। कृपया बाद में फिर कोशिश करें या Dhanvia सहायता से संपर्क करें।',
  'Your browser blocked the Google sign-in window. Allow pop-ups for this website, then try again.': 'आपके ब्राउज़र ने Google साइन-इन विंडो को रोक दिया। इस वेबसाइट के लिए पॉप-अप की अनुमति दें और फिर कोशिश करें।',
  'Google sign-in was closed before it finished. Click the sign-in button to try again.': 'Google साइन-इन पूरा होने से पहले विंडो बंद हो गई। फिर कोशिश करने के लिए साइन-इन बटन दबाएँ।',
  'A Google sign-in window is already open. Finish it or close it, then try again.': 'Google साइन-इन की एक विंडो पहले से खुली है। उसमें प्रक्रिया पूरी करें या उसे बंद करके फिर कोशिश करें।',
  'Could not connect to Google. Check your internet connection and try again.': 'Google से कनेक्ट नहीं हो सका। अपना इंटरनेट कनेक्शन जाँचें और फिर कोशिश करें।',
  'Google sign-in is temporarily unavailable. Please try again later or contact Dhanvia support.': 'Google साइन-इन अभी उपलब्ध नहीं है। कृपया बाद में फिर कोशिश करें या Dhanvia सहायता से संपर्क करें।',
  'Too many sign-in attempts. Please wait a few minutes before trying again.': 'साइन-इन के बहुत अधिक प्रयास हुए हैं। कृपया कुछ मिनट रुककर फिर कोशिश करें।',
  'This email already has an account. Sign in using the method you used before.': 'इस ईमेल से पहले से खाता बना है। कृपया उसी तरीके से साइन-इन करें जिसका आपने पहले उपयोग किया था।',
  'This account is currently unavailable. Please contact Dhanvia support.': 'यह खाता अभी उपलब्ध नहीं है। कृपया Dhanvia सहायता से संपर्क करें।',
}

function translate(language: TeamLanguage, englishText: string) {
  return language === 'hi' ? hindiTranslations[englishText] ?? englishText : englishText
}

const googleAuthErrorMessages: Record<string, string> = {
  'auth/unauthorized-domain': 'Google sign-in is not available on this website yet. Please try again later or contact Dhanvia support.',
  'auth/popup-blocked': 'Your browser blocked the Google sign-in window. Allow pop-ups for this website, then try again.',
  'auth/popup-closed-by-user': 'Google sign-in was closed before it finished. Click the sign-in button to try again.',
  'auth/cancelled-popup-request': 'A Google sign-in window is already open. Finish it or close it, then try again.',
  'auth/network-request-failed': 'Could not connect to Google. Check your internet connection and try again.',
  'auth/operation-not-allowed': 'Google sign-in is temporarily unavailable. Please try again later or contact Dhanvia support.',
  'auth/invalid-api-key': 'Google sign-in is temporarily unavailable. Please try again later or contact Dhanvia support.',
  'auth/internal-error': 'Google sign-in could not be completed. Please refresh the page and try again. If the problem continues, contact Dhanvia support.',
  'auth/too-many-requests': 'Too many sign-in attempts. Please wait a few minutes before trying again.',
  'auth/account-exists-with-different-credential': 'This email already has an account. Sign in using the method you used before.',
  'auth/user-disabled': 'This account is currently unavailable. Please contact Dhanvia support.',
  'auth/invalid-credential': 'Google sign-in could not be completed. Please refresh the page and try again. If the problem continues, contact Dhanvia support.',
}

function getGoogleSignInErrorMessage(error: unknown, language: TeamLanguage) {
  if (
    typeof error === 'object'
    && error !== null
    && 'code' in error
    && typeof error.code === 'string'
    && error.code.startsWith('auth/')
  ) {
    console.error('Partner Google sign-in failed', { code: error.code })
    return translate(
      language,
      googleAuthErrorMessages[error.code] ?? 'Google sign-in is temporarily unavailable. Please try again later or contact Dhanvia support.',
    )
  }
  return error instanceof Error ? error.message : translate(language, 'Could not sign in with Google.')
}

function leadDetailsIdFromPath(path = window.location.pathname): string | null {
  const match = path.match(/^\/join-our-team\/leads\/([^/]+)\/?$/)
  if (!match) return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    return null
  }
}

function teamTabFromPath(path = window.location.pathname): TeamTab {
  if (leadDetailsIdFromPath(path)) return 'leadDetails'
  return path.endsWith('/submit') ? 'submit' : path.endsWith('/leads') ? 'leads' : path.endsWith('/notifications') ? 'notifications' : path.endsWith('/training') ? 'training' : path.endsWith('/offers') ? 'offers' : path.endsWith('/loan-calculator') ? 'calculator' : path.endsWith('/eligibility-checker') ? 'eligibility' : path.endsWith('/earnings') ? 'earnings' : path.endsWith('/account') ? 'account' : path.endsWith('/settings') ? 'settings' : 'overview'
}

const emptyPayoutDetails: TeamPayoutDetailsInput = {
  beneficiaryName: '',
  accountNumber: '',
  bankName: '',
  ifsc: '',
  accountType: 'savings',
  branch: '',
  upiId: '',
}

function formatInr(amount: number, language: TeamLanguage = 'en'): string {
  return new Intl.NumberFormat(language === 'hi' ? 'hi-IN' : 'en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(amount)
}

function calculateEmi(principal: number, annualRate: number, months: number) {
  if (!Number.isFinite(principal) || !Number.isFinite(annualRate) || !Number.isFinite(months) || principal <= 0 || months <= 0) {
    return { monthlyEmi: 0, totalInterest: 0, totalRepayment: 0 }
  }
  const monthlyRate = annualRate / 1200
  const monthlyEmi = monthlyRate === 0
    ? principal / months
    : principal * monthlyRate * ((1 + monthlyRate) ** months) / (((1 + monthlyRate) ** months) - 1)
  const totalRepayment = monthlyEmi * months
  return { monthlyEmi, totalInterest: Math.max(0, totalRepayment - principal), totalRepayment }
}

function calculateAffordableLoanAmount(monthlyIncome: number, monthlyObligations: number, annualRate: number, months: number) {
  const affordableEmi = Math.max(0, monthlyIncome * 0.5 - monthlyObligations)
  const monthlyRate = annualRate / 1200
  const amount = monthlyRate === 0
    ? affordableEmi * months
    : affordableEmi * (1 - (1 + monthlyRate) ** -months) / monthlyRate
  return { affordableEmi, amount }
}

function buildEligibilityChecks(loanType: LoanType, form: EligibilityForm, language: TeamLanguage): EligibilityCheck[] {
  const monthlyIncome = loanType === 'Business Loan' ? form.monthlyBusinessProfit : form.monthlyIncome
  const emi = calculateEmi(form.loanAmount, form.annualRate, form.tenureMonths).monthlyEmi
  const { affordableEmi } = calculateAffordableLoanAmount(monthlyIncome, form.monthlyObligations, form.annualRate, form.tenureMonths)
  const repaymentFits = affordableEmi > 0 && emi <= affordableEmi
  const repaymentCheck: EligibilityCheck = {
    label: 'Estimated repayment capacity',
    detail: `${translate(language, 'Estimated EMI')} ${formatInr(emi, language)} · ${translate(language, 'budget')} ${formatInr(affordableEmi, language)} ${translate(language, 'per month')}`,
    status: repaymentFits ? 'met' : 'not-met',
  }

  if (loanType === 'Home Loan') {
    const minimumIncomeStatus: EligibilityCheckStatus = form.homeIncomeType === 'self_employed'
      ? form.monthlyIncome * 12 >= 200_000 ? 'met' : 'not-met'
      : form.homeIncomeType === 'nri'
        ? form.monthlyIncome > 0 ? 'review' : 'not-met'
        : form.monthlyIncome >= 10_000 ? 'met' : 'not-met'
    return [
      { label: 'Applicant age', detail: 'The supplied bank criteria list ages 21–65 for salaried and self-employed applicants.', status: form.age >= 21 && form.age <= 65 ? 'met' : 'not-met' },
      { label: 'Income indicator', detail: form.homeIncomeType === 'self_employed' ? 'Listed minimum business income: ₹2 lakh per year.' : form.homeIncomeType === 'nri' ? 'Use net monthly income for this estimate; lender thresholds may differ.' : 'Listed minimum salary: ₹10,000 per month.', status: minimumIncomeStatus },
      { label: 'Monthly repayment capacity', detail: `${translate(language, 'Available planning EMI')} ${formatInr(affordableEmi, language)} ${translate(language, 'per month')}`, status: affordableEmi > 0 ? 'met' : 'not-met' },
    ]
  }

  if (loanType === 'Personal Loan') {
    const minimumIncome = form.salaryCategory === 'bank_employee' ? 20000 : form.salaryCategory === 'this_bank_salary' ? 25000 : 30000
    const checks: EligibilityCheck[] = [
      { label: 'Applicant age', detail: 'Some bank criteria list ages 21–60 years.', status: form.age >= 21 && form.age <= 60 ? 'met' : 'not-met' },
      { label: 'Net monthly income', detail: `Illustrative listed minimum: ${formatInr(minimumIncome, language)}; requirements vary by bank.`, status: form.monthlyIncome >= minimumIncome ? 'met' : 'not-met' },
      { label: 'Work experience', detail: 'At least 1 year is listed.', status: form.workExperienceYears >= 1 ? 'met' : 'not-met' },
      { label: 'Employer type', detail: 'MNC, public limited, or private limited employers are listed.', status: form.employerType !== 'Other' ? 'met' : 'not-met' },
      { label: 'Education', detail: 'Graduation or diploma is listed.', status: form.qualification !== 'Other' ? 'met' : 'not-met' },
      repaymentCheck,
      { label: 'Credit score indicator', detail: 'A score of 750+ is generally considered good; this is not a guaranteed cutoff.', status: form.creditScore >= 750 ? 'met' : 'review' },
    ]
    return checks
  }

  const supportedConstitution = form.businessConstitution !== 'Other'
  const supportedSector = form.businessSector !== 'Other'
  return [
    { label: 'Applicant age at maturity', detail: 'Some bank criteria list a minimum age of 25 and a maximum age of 65 at maturity.', status: form.age >= 25 && form.age + form.tenureMonths / 12 <= 65 ? 'met' : 'not-met' },
    { label: 'Business vintage', detail: 'At least 3 years in business is listed.', status: form.businessYears >= 3 ? 'met' : 'not-met' },
    { label: 'Annual turnover', detail: 'Listed minimum turnover: ₹40 lakh.', status: form.annualTurnover >= 4_000_000 ? 'met' : 'not-met' },
    { label: 'Profit history', detail: 'At least 1 profitable year is listed.', status: form.profitableYears >= 1 ? 'met' : 'not-met' },
    { label: 'Business constitution', detail: 'Sole proprietorship, partnership, private limited, trust, and LLP are listed.', status: supportedConstitution ? 'met' : 'not-met' },
    { label: 'Business sector', detail: 'Manufacturing, trading, and services are listed.', status: supportedSector ? 'met' : 'not-met' },
    { label: 'Loan amount', detail: 'The eligibility page lists ₹3 lakh–₹1 crore; other product pages show different limits.', status: form.loanAmount >= 300_000 && form.loanAmount <= 10_000_000 ? 'met' : 'not-met' },
    repaymentCheck,
  ]
}

type LoanCalculatorContentProps = {
  loanType: CalculatorLoanType
  amount: number
  annualRate: number
  months: number
  results: ReturnType<typeof calculateEmi>
  language: TeamLanguage
  onLoanTypeChange: (loanType: CalculatorLoanType) => void
  onAmountChange: (amount: number) => void
  onRateChange: (rate: number) => void
  onMonthsChange: (months: number) => void
}

function LoanCalculatorContent({
  loanType,
  amount,
  annualRate,
  months,
  results,
  language,
  onLoanTypeChange,
  onAmountChange,
  onRateChange,
  onMonthsChange,
}: LoanCalculatorContentProps) {
  const t = (text: string) => translate(language, text)
  const minimumAmount = loanType === 'Home Loan' ? 100000 : 10000

  return (
    <div className="team-calculator-card">
      <div className="team-calculator-type-switch" role="group" aria-label={t('Choose loan type')}>
        {(['Home Loan', 'Personal Loan', 'Business Loan'] as const).map((type) => (
          <button
            key={type}
            type="button"
            className={loanType === type ? 'is-selected' : ''}
            aria-pressed={loanType === type}
            onClick={() => onLoanTypeChange(type)}
          >
            {t(type)}
          </button>
        ))}
      </div>
      <div className="team-calculator-layout">
        <div className="team-calculator-controls">
          <label className="team-calculator-field">
            <span className="team-calculator-field-heading"><span>{t('Loan amount')}</span><strong>{formatInr(amount, language)}</strong></span>
            <input
              type="number"
              min={minimumAmount}
              max={100000000}
              step={10000}
              value={amount}
              onChange={(event) => onAmountChange(Math.min(100000000, Math.max(minimumAmount, Number(event.target.value) || 0)))}
            />
            <input
              className="team-calculator-range"
              type="range"
              min={minimumAmount}
              max={100000000}
              step={100000}
              value={amount}
              aria-label={t('Loan amount')}
              onChange={(event) => onAmountChange(Number(event.target.value))}
            />
          </label>
          <label className="team-calculator-field">
            <span className="team-calculator-field-heading"><span>{t('Interest rate (annual)')}</span><strong>{annualRate.toFixed(2)}%</strong></span>
            <input type="number" min={0} max={20} step={0.05} value={annualRate} onChange={(event) => onRateChange(Math.min(20, Math.max(0, Number(event.target.value) || 0)))} />
            <input className="team-calculator-range" type="range" min={0} max={20} step={0.1} value={annualRate} aria-label={t('Interest rate (annual)')} onChange={(event) => onRateChange(Number(event.target.value))} />
          </label>
          <label className="team-calculator-field">
            <span className="team-calculator-field-heading"><span>{t('Tenure (months)')}</span><strong>{months} {t('months')}</strong></span>
            <input type="number" min={1} max={360} step={1} value={months} onChange={(event) => onMonthsChange(Math.min(360, Math.max(1, Number(event.target.value) || 1)))} />
            <input className="team-calculator-range" type="range" min={1} max={360} step={1} value={months} aria-label={t('Tenure (months)')} onChange={(event) => onMonthsChange(Number(event.target.value))} />
          </label>
        </div>
        <aside className="team-calculator-result" aria-live="polite">
          <span>{t('Monthly EMI')}</span>
          <strong>{formatInr(results.monthlyEmi, language)}</strong>
          <dl>
            <div><dt>{t('Principal amount')}</dt><dd>{formatInr(amount, language)}</dd></div>
            <div><dt>{t('Total interest payable')}</dt><dd>{formatInr(results.totalInterest, language)}</dd></div>
            <div><dt>{t('Total repayment')}</dt><dd>{formatInr(results.totalRepayment, language)}</dd></div>
          </dl>
        </aside>
      </div>
      <p className="team-calculator-disclaimer">
        <span className="team-desktop-copy">{t('Illustrative estimate only; default rate and term are examples. Actual EMI may vary by lender, fees, and loan terms.')}</span>
        <span className="team-mobile-copy">{t('Estimate only; actual offers vary by lender.')}</span>
      </p>
    </div>
  )
}

function commissionStatusLabel(status: TeamEarnings['commissions'][number]['status'], language: TeamLanguage): string {
  if (status === 'paid') return translate(language, 'Paid')
  if (status === 'pending_approval') return translate(language, 'Pending admin approval')
  if (status === 'awaiting_bank_details') return translate(language, 'Add payment details')
  if (status === 'ready_for_payout') return translate(language, 'Approved · ready for payout')
  return translate(language, 'Rejected')
}

const teamLeadTrackingSteps = [
  { status: 'verification_pending', label: 'Verification pending', shortLabel: 'Verify' },
  { status: 'verification_confirmed', label: 'Verification confirmed', shortLabel: 'Verified' },
  { status: 'loan_processing', label: 'Loan in process', shortLabel: 'Processing' },
  { status: 'loan_disbursed', label: 'Loan successfully disbursed', shortLabel: 'Disbursed' },
  { status: 'commission_earned', label: 'Commission earned', shortLabel: 'Commission' },
] as const

function trackingStatusLabel(status: string, language: TeamLanguage = 'en') {
  return translate(language, teamLeadTrackingSteps.find((step) => step.status === status)?.label ?? 'Verification pending')
}

const loanForms: Record<LoanType, {
  summary: string
  overview: LoanField[]
  eligibility: LoanField[]
  documents: LoanDocumentGroup[]
}> = {
  'Personal Loan': {
    summary: 'Unsecured personal loan; collateral is usually not required.',
    overview: [
      { id: 'purpose', label: 'Loan purpose', options: ['Medical', 'Wedding', 'Travel', 'Education', 'Debt Consolidation', 'Personal Expenses'] },
      { id: 'tenure', label: 'Loan tenure', placeholder: 'Generally 1–5 years' },
      { id: 'interestRate', label: 'Interest rate', placeholder: 'Depends on bank/NBFC and customer profile' },
      { id: 'applicantType', label: 'Applicant type', options: ['Salaried', 'Self-employed'] },
    ],
    eligibility: [
      { id: 'age', label: 'Applicant age', placeholder: 'Minimum 21; maximum generally 60–65 years' },
      { id: 'monthlyIncome', label: 'Monthly income', placeholder: 'Generally ₹15,000–₹25,000+' },
      { id: 'cibilScore', label: 'CIBIL score', placeholder: '700+ preferred' },
      { id: 'jobExperience', label: 'Job experience', placeholder: 'Generally 6–12 months' },
      { id: 'businessVintage', label: 'Business vintage', placeholder: 'Generally 2–3 years (self-employed)' },
      { id: 'bankStatementPeriod', label: 'Bank statement period', placeholder: 'Last 3–6 months' },
      { id: 'existingEmi', label: 'Existing EMI', placeholder: 'Should be within repayment capacity' },
      { id: 'incomeStability', label: 'Income stability', placeholder: 'Required' },
    ],
    documents: [
      { key: 'salaried', title: 'Salaried applicant', audience: 'applicant', items: [
        { id: 'pan', label: 'PAN card', requirement: 'Required' },
        { id: 'aadhaar', label: 'Aadhaar card / KYC ID', requirement: 'Required' },
        { id: 'photo', label: 'Passport-size photograph', requirement: 'Required' },
        { id: 'addressProof', label: 'Address proof', requirement: 'If required' },
        { id: 'salarySlips', label: 'Last 3–6 months salary slips', requirement: 'Required' },
        { id: 'bankStatement', label: 'Last 6 months bank statement', requirement: 'Required' },
        { id: 'form16', label: 'Form 16', requirement: 'If requested' },
        { id: 'employmentProof', label: 'Employment proof', requirement: 'Required' },
      ] },
      { key: 'self-employed', title: 'Self-employed applicant', audience: 'applicant', items: [
        { id: 'pan', label: 'PAN card', requirement: 'Required' },
        { id: 'aadhaar', label: 'Aadhaar card / KYC ID', requirement: 'Required' },
        { id: 'photo', label: 'Passport-size photograph', requirement: 'Required' },
        { id: 'addressProof', label: 'Address proof', requirement: 'If required' },
        { id: 'bankStatement', label: 'Last 6 months bank statement', requirement: 'Required' },
        { id: 'itr', label: 'Last 2–3 years ITR', requirement: 'Usually required' },
        { id: 'businessRegistration', label: 'Business registration proof', requirement: 'If applicable' },
        { id: 'gst', label: 'GST certificate', requirement: 'If applicable' },
        { id: 'financials', label: 'Balance sheet & P&L', requirement: 'If requested' },
      ] },
    ],
  },
  'Home Loan': {
    summary: 'Secured loan; the financed property is the collateral. Co-applicants may be allowed.',
    overview: [
      { id: 'purpose', label: 'Loan purpose', options: ['New Property', 'Resale Property', 'Construction', 'Plot Purchase', 'Renovation'] },
      { id: 'tenure', label: 'Loan tenure', placeholder: 'Generally up to 20–30 years' },
      { id: 'interestRate', label: 'Interest rate', placeholder: 'Depends on bank/NBFC and applicant profile' },
      { id: 'applicantType', label: 'Applicant type', options: ['Salaried', 'Self-employed'] },
    ],
    eligibility: [
      { id: 'age', label: 'Applicant age', placeholder: 'Generally 21+; age at maturity usually 60–70 years' },
      { id: 'cibilScore', label: 'CIBIL score', placeholder: '700–750+ preferred' },
      { id: 'jobExperience', label: 'Job experience', placeholder: 'Generally 1–2 years preferred' },
      { id: 'businessVintage', label: 'Business vintage', placeholder: 'Generally 2–3 years preferred' },
      { id: 'income', label: 'Stable, verifiable income', placeholder: 'Enter monthly income' },
      { id: 'bankStatementPeriod', label: 'Bank statement period', placeholder: 'Generally 6–12 months' },
      { id: 'itrPeriod', label: 'ITR coverage', placeholder: 'Generally 2–3 years for self-employed' },
      { id: 'existingEmi', label: 'Existing EMI', placeholder: 'Should be within repayment capacity' },
      { id: 'propertyVerification', label: 'Property verification', placeholder: 'Legal and technical verification required' },
    ],
    documents: [
      { key: 'salaried', title: 'Salaried applicant', audience: 'applicant', items: [
        { id: 'pan', label: 'PAN card', requirement: 'Required' },
        { id: 'aadhaar', label: 'Aadhaar card / KYC ID', requirement: 'Required' },
        { id: 'photo', label: 'Passport-size photograph', requirement: 'Required' },
        { id: 'addressProof', label: 'Address proof', requirement: 'Required' },
        { id: 'salarySlips', label: 'Last 3–6 months salary slips', requirement: 'Required' },
        { id: 'bankStatement', label: 'Last 6–12 months bank statement', requirement: 'Required' },
        { id: 'form16', label: 'Form 16 (1–2 years)', requirement: 'If requested' },
        { id: 'employmentProof', label: 'Employment proof', requirement: 'Required' },
        { id: 'existingLoan', label: 'Existing loan statement', requirement: 'If applicable' },
      ] },
      { key: 'self-employed', title: 'Self-employed applicant', audience: 'applicant', items: [
        { id: 'pan', label: 'PAN card', requirement: 'Required' },
        { id: 'aadhaar', label: 'Aadhaar card / KYC ID', requirement: 'Required' },
        { id: 'photo', label: 'Passport-size photograph', requirement: 'Required' },
        { id: 'addressProof', label: 'Address proof', requirement: 'Required' },
        { id: 'bankStatement', label: 'Last 6–12 months bank statement', requirement: 'Required' },
        { id: 'itr', label: 'Last 2–3 years ITR', requirement: 'Usually required' },
        { id: 'businessRegistration', label: 'Business registration proof', requirement: 'If applicable' },
        { id: 'gst', label: 'GST certificate', requirement: 'If applicable' },
        { id: 'financials', label: 'Balance sheet & P&L', requirement: 'Usually required' },
        { id: 'existingLoan', label: 'Existing loan statement', requirement: 'If applicable' },
      ] },
      { key: 'property', title: 'Property documents', audience: 'property', items: [
        { id: 'agreement', label: 'Agreement for sale', requirement: 'Required, as applicable' },
        { id: 'saleDeed', label: 'Sale deed / title deed', requirement: 'Required, as applicable' },
        { id: 'ownershipChain', label: 'Previous chain of ownership', requirement: 'If applicable' },
        { id: 'allotmentLetter', label: 'Property allotment letter', requirement: 'For builder properties' },
        { id: 'buildingPlan', label: 'Approved building plan', requirement: 'As applicable' },
        { id: 'propertyTax', label: 'Property tax receipt', requirement: 'If applicable' },
        { id: 'encumbrance', label: 'Encumbrance certificate', requirement: 'If requested' },
        { id: 'rera', label: 'RERA registration details', requirement: 'If applicable' },
        { id: 'builderNoc', label: 'Builder NOC', requirement: 'If applicable' },
        { id: 'constructionEstimate', label: 'Construction estimate', requirement: 'For construction loan' },
        { id: 'propertyOwnership', label: 'Property ownership documents', requirement: 'Required' },
        { id: 'valuation', label: 'Property valuation report', requirement: 'Lender verification' },
      ] },
    ],
  },
  'Business Loan': {
    summary: 'Secured or unsecured loan; eligibility depends on the business and lender.',
    overview: [
      { id: 'loanSecurity', label: 'Loan type', options: ['Secured', 'Unsecured'] },
      { id: 'purpose', label: 'Loan purpose', options: ['Business Expansion', 'Working Capital', 'Machinery', 'Inventory', 'Office Expansion'] },
      { id: 'tenure', label: 'Loan tenure', placeholder: 'Generally 1–7 years' },
      { id: 'interestRate', label: 'Interest rate', placeholder: 'Depends on lender and business profile' },
      { id: 'collateral', label: 'Collateral', placeholder: 'May or may not be required' },
      { id: 'businessType', label: 'Business constitution', options: ['Proprietorship', 'Partnership', 'LLP', 'Private Limited Company'] },
    ],
    eligibility: [
      { id: 'age', label: 'Applicant age', placeholder: 'Generally 21–65 years' },
      { id: 'cibilScore', label: 'CIBIL score', placeholder: '700+ preferred' },
      { id: 'businessVintage', label: 'Business vintage', placeholder: 'Generally 2–3 years' },
      { id: 'annualTurnover', label: 'Annual turnover', placeholder: 'Depends on loan amount and lender' },
      { id: 'annualProfit', label: 'Annual profit', placeholder: 'Stable profitability preferred' },
      { id: 'itrPeriod', label: 'ITR coverage', placeholder: 'Generally 2–3 years' },
      { id: 'bankStatementPeriod', label: 'Bank statement period', placeholder: 'Generally 6–12 months' },
      { id: 'gstRegistration', label: 'GST registration', options: ['Registered', 'Not registered', 'Not applicable'] },
      { id: 'businessRegistration', label: 'Business registration', placeholder: 'Required as applicable' },
      { id: 'existingEmi', label: 'Existing EMI', placeholder: 'Should be within repayment capacity' },
      { id: 'businessBanking', label: 'Business banking', placeholder: 'Active business bank account' },
      { id: 'businessStability', label: 'Business stability', placeholder: 'Required' },
    ],
    documents: [
      { key: 'business', title: 'Business and applicant documents', audience: 'business', items: [
        { id: 'applicantPan', label: 'Applicant PAN card', requirement: 'Required' },
        { id: 'applicantKyc', label: 'Applicant Aadhaar / KYC ID', requirement: 'Required' },
        { id: 'businessPan', label: 'Business PAN card', requirement: 'If applicable' },
        { id: 'photo', label: 'Passport-size photograph', requirement: 'Required' },
        { id: 'addressProof', label: 'Address proof', requirement: 'Required' },
        { id: 'businessAddress', label: 'Business address proof', requirement: 'Required' },
        { id: 'gst', label: 'GST registration certificate', requirement: 'If applicable' },
        { id: 'gstReturns', label: 'GST returns', requirement: 'If registered / requested' },
        { id: 'udyam', label: 'Udyam registration certificate', requirement: 'If applicable' },
        { id: 'bankStatement', label: 'Last 6–12 months bank statements', requirement: 'Required' },
        { id: 'itr', label: 'Last 2–3 years ITR', requirement: 'Usually required' },
        { id: 'balanceSheet', label: 'Balance sheet', requirement: 'Usually required' },
        { id: 'profitLoss', label: 'Profit & loss statement', requirement: 'Usually required' },
        { id: 'registration', label: 'Business registration certificate', requirement: 'As applicable' },
        { id: 'existingLoan', label: 'Existing loan statement', requirement: 'If applicable' },
        { id: 'projectReport', label: 'Project report', requirement: 'If requested' },
        { id: 'machineryQuotation', label: 'Machinery quotation', requirement: 'For machinery loan' },
        { id: 'stockStatement', label: 'Stock statement', requirement: 'If requested' },
        { id: 'propertyDocuments', label: 'Property documents', requirement: 'For secured business loan' },
      ] },
      { key: 'constitution', title: 'Business constitution documents', audience: 'business', items: [
        { id: 'proprietorship', label: 'Shop Act / trade licence / business proof', requirement: 'Required for this constitution', applicableTo: 'Proprietorship' },
        { id: 'partnership', label: 'Partnership deed and firm PAN', requirement: 'Required for this constitution', applicableTo: 'Partnership' },
        { id: 'llp', label: 'Certificate of incorporation, LLP agreement and LLP PAN', requirement: 'Required for this constitution', applicableTo: 'LLP' },
        { id: 'company', label: 'Certificate of incorporation, MOA, AOA and company PAN', requirement: 'Required for this constitution', applicableTo: 'Private Limited Company' },
        { id: 'directorKyc', label: 'Director KYC and board resolution', requirement: 'If requested', applicableTo: 'Private Limited Company' },
      ] },
    ],
  },
}

const emptyLead = () => ({
  name: '',
  phone: '',
  email: '',
  loanType: 'Home Loan' as LoanType,
  loanAmount: '',
  city: '',
  notes: '',
  loanDetails: {} as Record<string, string>,
})

function activeDocumentGroups(loanType: LoanType, loanDetails: Record<string, string>) {
  const applicantType = loanDetails['overview.applicantType']
  const businessType = loanDetails['overview.businessType']
  return loanForms[loanType].documents
    .filter((group) => {
      if (group.audience === 'applicant') return Boolean(applicantType) && group.title.startsWith(applicantType ?? '')
      if (group.key === 'constitution') return Boolean(businessType)
      return true
    })
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.applicableTo || item.applicableTo === businessType),
    }))
}

function documentLabel(loanType: LoanType, key: string) {
  for (const group of loanForms[loanType].documents) {
    for (const item of group.items) {
      if (`documents.${group.key}.${item.id}` === key) return item.label
    }
  }
  return key
}

function matchesIdentityDocument(name: string, type: 'pan' | 'aadhaar') {
  const normalized = name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  return type === 'pan'
    ? /\bpan(?:\s*card)?\b/.test(normalized) || normalized.includes('permanent account number')
    : /\b(?:aadhaar|aadhar|addhar)(?:\s*card)?\b|\buidai\b/.test(normalized) || normalized.includes('unique identification')
}

function formatAadhaarNumber(value: string) {
  const digits = value.replace(/\D/g, '').slice(0, 12)
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ')
}

function loanDetailsForDisplay(lead: TeamLead) {
  const loanType = loanTypes.includes(lead.service as LoanType) ? lead.service as LoanType : 'Home Loan'
  return Object.entries(lead.loanDetails ?? {})
    .filter(([key, value]) => !key.startsWith('required.') && !key.startsWith('documents.') && Boolean(value.trim()))
    .map(([key, value]) => {
      const [group, fieldId] = key.split('.')
      const fields = group === 'overview' ? loanForms[loanType].overview : group === 'eligibility' ? loanForms[loanType].eligibility : []
      return { label: fields.find((field) => field.id === fieldId)?.label ?? stageLabel(fieldId ?? key), value }
    })
}

function formatFileSize(size?: number) {
  if (!size) return ''
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

function formatDate(value: string) {
  const parts = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(new Date(value))
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? ''
  return `${part('day')}-${part('month')}-${part('year')}`
}

function stageLabel(stage: string, language: TeamLanguage = 'en') {
  return translate(language, stage.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()))
}

function greetingForCurrentTime(language: TeamLanguage) {
  const hour = new Date().getHours()
  if (hour < 12) return translate(language, 'Good morning')
  if (hour < 17) return translate(language, 'Good afternoon')
  return translate(language, 'Good evening')
}

export function TeamPortalPage() {
  const [language, setLanguage] = useState<TeamLanguage>(() => window.localStorage.getItem(teamLanguageStorageKey) === 'hi' ? 'hi' : 'en')
  const [member, setMember] = useState<TeamMember | null>(null)
  const [leads, setLeads] = useState<TeamLead[]>([])
  const [notifications, setNotifications] = useState<TeamPartnerNotification[]>([])
  const [trainingItems, setTrainingItems] = useState<TeamTrainingItem[]>([])
  const [loadingTraining, setLoadingTraining] = useState(true)
  const [trainingError, setTrainingError] = useState('')
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0)
  const [notificationPage, setNotificationPage] = useState(1)
  const [notificationTotalPages, setNotificationTotalPages] = useState(1)
  const [loadingMoreNotifications, setLoadingMoreNotifications] = useState(false)
  const [withdrawingLeadId, setWithdrawingLeadId] = useState<string | null>(null)
  const [earnings, setEarnings] = useState<TeamEarnings | null>(null)
  const [loadingSession, setLoadingSession] = useState(true)
  const [loadingLeads, setLoadingLeads] = useState(() => ['leads', 'leadDetails'].includes(teamTabFromPath()))
  const [loadingEarnings, setLoadingEarnings] = useState(() => ['account', 'earnings'].includes(teamTabFromPath()))
  const [savingPayoutDetails, setSavingPayoutDetails] = useState(false)
  const [savingProfile, setSavingProfile] = useState(false)
  const [profilePhotoFile, setProfilePhotoFile] = useState<File | null>(null)
  const [profilePhotoPreview, setProfilePhotoPreview] = useState<string | null>(null)
  const profilePhotoInputRef = useRef<HTMLInputElement>(null)
  const [aadhaarPdfFile, setAadhaarPdfFile] = useState<File | null>(null)
  const [partnerProfileForm, setPartnerProfileForm] = useState({ name: '', phone: '', state: '', district: '', aadhaarNumber: '' })
  const [sessionError, setSessionError] = useState('')
  const [identity, setIdentity] = useState({ name: '', email: '', phone: '' })
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('signup')
  const [accountTab, setAccountTab] = useState<TeamTab>(teamTabFromPath)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [isCalculatorOpen, setIsCalculatorOpen] = useState(false)
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(() => leadDetailsIdFromPath())
  const [busy, setBusy] = useState(false)
  const [authLoading, setAuthLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [lead, setLead] = useState(emptyLead)
  const [editingLeadId, setEditingLeadId] = useState<string | null>(null)
  const [files, setFiles] = useState<Record<string, File>>({})
  const [manualDocuments, setManualDocuments] = useState<ManualDocument[]>([])
  const [manualDocumentName, setManualDocumentName] = useState('')
  const [pendingDocumentFile, setPendingDocumentFile] = useState<File | null>(null)
  const [existingDocuments, setExistingDocuments] = useState<NonNullable<TeamLead['documents']>>([])
  const [panNumber, setPanNumber] = useState('')
  const [aadhaarNumber, setAadhaarNumber] = useState('')
  const [payoutForm, setPayoutForm] = useState<TeamPayoutDetailsInput>(emptyPayoutDetails)
  const [calculatorLoanType, setCalculatorLoanType] = useState<CalculatorLoanType>('Home Loan')
  const [calculatorAmount, setCalculatorAmount] = useState(5_000_000)
  const [calculatorRate, setCalculatorRate] = useState(8.5)
  const [calculatorMonths, setCalculatorMonths] = useState(240)
  const [eligibilityLoanType, setEligibilityLoanType] = useState<LoanType>('Home Loan')
  const [eligibilityForm, setEligibilityForm] = useState(initialEligibilityForm)
  const [eligibilityChecked, setEligibilityChecked] = useState(false)
  const [showPayoutForm, setShowPayoutForm] = useState(false)
  const t = (text: string) => translate(language, text)
  const isMobileMoreActive = ['notifications', 'training', 'offers', 'calculator', 'eligibility', 'account', 'settings'].includes(accountTab)
  const memberStatus = member?.status
  const uploadedDocumentNames = [
    ...manualDocuments.map((document) => document.name),
    ...existingDocuments.map((document) => document.name),
  ]
  const hasPanDocument = uploadedDocumentNames.some((name) => matchesIdentityDocument(name, 'pan'))
  const hasAadhaarDocument = uploadedDocumentNames.some((name) => matchesIdentityDocument(name, 'aadhaar'))

  useEffect(() => {
    if (!mobileNavOpen) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileNavOpen(false)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [mobileNavOpen])
  const toastMessage = error || sessionError
  const calculatorResults = calculateEmi(calculatorAmount, calculatorRate, calculatorMonths)
  const eligibilityIncome = eligibilityLoanType === 'Business Loan' ? eligibilityForm.monthlyBusinessProfit : eligibilityForm.monthlyIncome
  const eligibilityCapacity = calculateAffordableLoanAmount(eligibilityIncome, eligibilityForm.monthlyObligations, eligibilityForm.annualRate, eligibilityForm.tenureMonths)
  const eligibilityChecks = buildEligibilityChecks(eligibilityLoanType, eligibilityForm, language)
  const eligibilityLoanCeiling = eligibilityLoanType === 'Home Loan' ? 100_000_000 : 10_000_000
  const estimatedEligibleAmount = Math.min(eligibilityLoanCeiling, eligibilityCapacity.amount)
  const eligibilityHasNotMet = eligibilityChecks.some((check) => check.status === 'not-met')
  const eligibilityNeedsReview = eligibilityChecks.some((check) => check.status === 'review')
  const eligibilitySummary = eligibilityHasNotMet
    ? 'Some criteria need attention'
    : eligibilityNeedsReview
      ? 'Most indicators look aligned; review the flagged item'
      : 'Initial indicators look aligned'

  useEffect(() => {
    if (!profilePhotoPreview) return
    return () => URL.revokeObjectURL(profilePhotoPreview)
  }, [profilePhotoPreview])

  useEffect(() => {
    if (!toastMessage) return
    const timeoutId = window.setTimeout(() => {
      setError('')
      setSessionError('')
    }, 5000)
    return () => window.clearTimeout(timeoutId)
  }, [toastMessage])

  function clearIdentityNumbers() {
    setPanNumber('')
    setAadhaarNumber('')
    setError('')
  }

  function changeLanguage(nextLanguage: TeamLanguage) {
    setLanguage(nextLanguage)
    try {
      window.localStorage.setItem(teamLanguageStorageKey, nextLanguage)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save your language preference.')
    }
  }

  function changeCalculatorLoanType(nextType: CalculatorLoanType) {
    setCalculatorLoanType(nextType)
    if (nextType === 'Home Loan') {
      setCalculatorAmount(5_000_000)
      setCalculatorRate(8.5)
      setCalculatorMonths(240)
    } else if (nextType === 'Personal Loan') {
      setCalculatorAmount(500_000)
      setCalculatorRate(12)
      setCalculatorMonths(60)
    } else {
      setCalculatorAmount(1_000_000)
      setCalculatorRate(14)
      setCalculatorMonths(60)
    }
  }

  function changeEligibilityLoanType(nextType: LoanType) {
    setEligibilityLoanType(nextType)
    setEligibilityChecked(false)
    if (nextType === 'Home Loan') {
      setEligibilityForm({ ...initialEligibilityForm, loanAmount: 5_000_000, monthlyIncome: 125_000, annualRate: 8.5, tenureMonths: 240 })
    } else if (nextType === 'Personal Loan') {
      setEligibilityForm({ ...initialEligibilityForm, loanAmount: 500_000, monthlyIncome: 50_000, annualRate: 10.99, tenureMonths: 60 })
    } else {
      setEligibilityForm({ ...initialEligibilityForm, loanAmount: 1_000_000, monthlyIncome: 0, monthlyBusinessProfit: 200_000, annualRate: 14, tenureMonths: 60 })
    }
  }

  function updateEligibilityField<Key extends keyof EligibilityForm>(key: Key, value: EligibilityForm[Key]) {
    setEligibilityForm((current) => ({ ...current, [key]: value }))
  }

  function navigateToTab(tab: StandardTeamTab) {
    setMobileNavOpen(false)
    setIsCalculatorOpen(false)
    if (window.location.pathname !== teamTabPaths[tab]) {
      window.history.pushState({ teamTab: tab }, '', teamTabPaths[tab])
    }
    setSelectedLeadId(null)
    if ((tab === 'earnings' || tab === 'account') && accountTab !== tab) {
      setError('')
      setLoadingEarnings(true)
    }
    setAccountTab(tab)
  }

  function openLeadDetails(item: TeamLead) {
    const path = `/join-our-team/leads/${encodeURIComponent(item._id)}`
    if (window.location.pathname !== path) window.history.pushState({ teamTab: 'leadDetails', leadId: item._id }, '', path)
    setIsCalculatorOpen(false)
    setSelectedLeadId(item._id)
    setAccountTab('leadDetails')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  useEffect(() => {
    const handleBackNavigation = () => {
      const tab = teamTabFromPath()
      setIsCalculatorOpen(false)
      setSelectedLeadId(leadDetailsIdFromPath())
      if (tab === 'earnings' || tab === 'account') {
        setError('')
        setLoadingEarnings(true)
      }
      setAccountTab(tab)
    }
    window.addEventListener('popstate', handleBackNavigation)
    return () => window.removeEventListener('popstate', handleBackNavigation)
  }, [])

  const loadLeads = useCallback(async () => {
    setLoadingLeads(true)
    try {
      const result = await teamApi.leads()
      setLeads(result.items)
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        setMember(null)
        setLeads([])
        setNotifications([])
        setUnreadNotificationCount(0)
        setNotificationPage(1)
        setNotificationTotalPages(1)
      } else {
        setError(caught instanceof Error ? caught.message : 'Could not load your leads.')
      }
    } finally {
      setLoadingLeads(false)
    }
  }, [])

  async function loadMoreNotifications() {
    const nextPage = notificationPage + 1
    if (nextPage > notificationTotalPages || loadingMoreNotifications) return
    setLoadingMoreNotifications(true)
    try {
      const result = await teamApi.notifications(nextPage)
      setNotifications((current) => {
        const existingIds = new Set(current.map((item) => item.id))
        return [...current, ...result.items.filter((item) => !existingIds.has(item.id))]
      })
      setNotificationPage(nextPage)
      setNotificationTotalPages(result.totalPages)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load notification history.')
    } finally {
      setLoadingMoreNotifications(false)
    }
  }

  async function markNotificationRead(notification: TeamPartnerNotification) {
    if (notification.readAt) return
    try {
      await teamApi.markNotificationRead(notification.id)
      const readAt = new Date().toISOString()
      setNotifications((current) => current.map((item) => item.id === notification.id ? { ...item, readAt } : item))
      setUnreadNotificationCount((current) => Math.max(0, current - 1))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not mark this notification as read.')
    }
  }

  const fetchEarnings = useCallback(() => teamApi.earnings(), [])

  const loadEarnings = useCallback(async () => {
    try {
      setEarnings(await fetchEarnings())
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load your earnings.')
    } finally {
      setLoadingEarnings(false)
    }
  }, [fetchEarnings])

  useEffect(() => {
    if (!member || (accountTab !== 'earnings' && accountTab !== 'account')) return
    if (member.status !== 'approved') return
    let active = true
    fetchEarnings().then((result) => {
      if (active) setEarnings(result)
    }).catch((caught: unknown) => {
      if (active) setError(caught instanceof Error ? caught.message : 'Could not load your earnings.')
    }).finally(() => {
      if (active) setLoadingEarnings(false)
    })
    return () => { active = false }
  }, [accountTab, fetchEarnings, member])

  useEffect(() => {
    let active = true
    teamApi.session().then(async ({ member: current }) => {
      if (!active) return
      setMember(current)
      setIdentity({ name: current.name, email: current.email, phone: current.phone.replace(/^\+91/, '') })
      setPartnerProfileForm({
        name: current.name,
        phone: current.phone.replace(/^\+91/, ''),
        state: current.state,
        district: current.district,
        aadhaarNumber: '',
      })
      if (current.status !== 'rejected' && !current.profileComplete) {
        setAccountTab('account')
        setSelectedLeadId(null)
        window.history.replaceState({}, '', teamTabPaths.account)
      }
      if (current.profileReminderEmailSent === false) {
        setSessionError('Your in-app profile reminder is saved, but the email could not be sent. Please contact support if needed.')
      }
      if (current.status === 'approved') {
        if (active) setLoadingLeads(true)
        try {
          const result = await teamApi.leads()
          if (active) setLeads(result.items)
        } finally {
          if (active) setLoadingLeads(false)
        }
      }
    }).catch((caught: unknown) => {
      if (!active) return
      if (!(caught instanceof ApiError) || caught.status !== 401) {
        setSessionError(caught instanceof Error ? caught.message : 'Unable to check your sign-in.')
      }
    }).finally(() => {
      if (active) setLoadingSession(false)
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!member || member.status !== 'pending') return
    let active = true
    const timer = window.setInterval(() => {
      teamApi.session().then(async ({ member: current }) => {
        if (!active) return
        setMember(current)
        if (current.status === 'approved') {
          const result = await teamApi.leads()
          if (active) setLeads(result.items)
        }
      }).catch(() => {
        if (active) setSessionError('Could not refresh your approval status. Please reload the page.')
      })
    }, 15_000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [member])

  useEffect(() => {
    if (!member) return
    let active = true
    const refresh = async () => {
      try {
        const [leadResult, notificationResult] = await Promise.all([
          member.status === 'approved' ? teamApi.leads() : Promise.resolve(null),
          teamApi.notifications(),
        ])
        if (!active) return
        if (leadResult) setLeads(leadResult.items)
        setNotifications((current) => {
          const currentPageIds = new Set(notificationResult.items.map((item) => item.id))
          return [
            ...notificationResult.items,
            ...current.filter((item) => !currentPageIds.has(item.id)),
          ]
        })
        setUnreadNotificationCount(notificationResult.unreadCount)
        setNotificationTotalPages(notificationResult.totalPages)
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : 'Could not refresh lead updates.')
      }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), 15_000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [member])

  useEffect(() => {
    if (!memberStatus) return
    let active = true
    teamApi.training().then(({ items }) => {
      if (active) {
        setTrainingItems(items)
        setTrainingError('')
      }
    }).catch((caught: unknown) => {
      if (active) setTrainingError(caught instanceof Error ? caught.message : 'Could not load training materials.')
    }).finally(() => {
      if (active) setLoadingTraining(false)
    })
    return () => {
      active = false
    }
  }, [memberStatus])

  async function signInPartnerWithGoogle(event: FormEvent) {
    event.preventDefault()
    setError('')
    setMessage('')
    if (authMode === 'signup') {
      if (!indianPhone.test(identity.phone)) {
        setError('Enter a valid 10-digit Indian mobile number.')
        return
      }
      if (identity.name.trim().length < 2) {
        setError('Enter a valid full name.')
        return
      }
    }
    setBusy(true)
    setAuthLoading(true)
    try {
      const { signInWithGoogle } = await import('../lib/firebase')
      const googleAccount = await signInWithGoogle()
      const name = identity.name.trim() || googleAccount.displayName.trim()
      if (authMode === 'signup' && name.length < 2) {
        setError('Enter your full name or add a name to your Google account.')
        return
      }
      const result = await teamApi.authenticateGoogle({
        mode: authMode,
        idToken: googleAccount.idToken,
        email: googleAccount.email,
        ...(authMode === 'signup' ? { name, phone: identity.phone } : {}),
      })
      setLoadingTraining(true)
      setMember(result.member)
      setIdentity({ name: result.member.name, email: result.member.email, phone: result.member.phone.replace(/^\+91/, '') })
      setPartnerProfileForm({
        name: result.member.name,
        phone: result.member.phone.replace(/^\+91/, ''),
        state: result.member.state,
        district: result.member.district,
        aadhaarNumber: '',
      })
      if (result.member.status !== 'rejected' && !result.member.profileComplete) {
        setAccountTab('account')
        setSelectedLeadId(null)
        window.history.replaceState({}, '', teamTabPaths.account)
      }
      setMessage(result.member.status === 'approved'
        ? authMode === 'signup' ? 'Account created. Your partner account is ready.' : 'Signed in successfully.'
        : authMode === 'signup' ? 'Account created. It is now waiting for admin approval.' : 'Signed in. Your account is waiting for admin approval.')
      if (result.member.profileReminderEmailSent === false) {
        setError('Your in-app profile reminder is saved, but the email could not be sent. Please contact support if needed.')
      }
      if (result.member.status === 'approved') await loadLeads()
    } catch (caught) {
      setError(getGoogleSignInErrorMessage(caught, language))
    } finally {
      setBusy(false)
      setAuthLoading(false)
    }
  }

  async function signOut() {
    setBusy(true)
    setLoadingTraining(true)
    try {
      await teamApi.logout()
      const { signOutFromGoogle } = await import('../lib/firebase')
      await signOutFromGoogle()
      setMember(null)
      setLeads([])
      setNotifications([])
      setUnreadNotificationCount(0)
      setNotificationPage(1)
      setNotificationTotalPages(1)
      setEarnings(null)
      setMessage('')
      setError('')
      clearIdentityNumbers()
      setAccountTab('overview')
      setSelectedLeadId(null)
      window.history.replaceState({}, '', teamTabPaths.overview)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not sign out.')
    } finally {
      setBusy(false)
    }
  }

  async function savePayoutDetails(event: FormEvent) {
    event.preventDefault()
    setError('')
    setMessage('')
    setSavingPayoutDetails(true)
    try {
      const result = await teamApi.savePayoutDetails(payoutForm)
      setMessage(result.message)
      setPayoutForm(emptyPayoutDetails)
      setShowPayoutForm(false)
      await loadEarnings()
    } catch (caught) {
      const failure = caught instanceof Error ? caught.message : 'Could not save your payment details.'
      try {
        const freshEarnings = await teamApi.earnings()
        setEarnings(freshEarnings)
        if (freshEarnings.payoutDetails.saved) {
          setPayoutForm(emptyPayoutDetails)
          setShowPayoutForm(false)
        }
      } catch {
        setError(`${failure} Your payment status could not be refreshed; reload the page to check it.`)
        return
      }
      setError(failure)
    } finally {
      setSavingPayoutDetails(false)
    }
  }

  async function savePartnerProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    setError('')
    setMessage('')
    if (!member) return
    if (partnerProfileForm.name.trim().length < 2) {
      setError('Enter your full name.')
      return
    }
    if (!indianPhone.test(partnerProfileForm.phone)) {
      setError('Enter a valid 10-digit Indian mobile number.')
      return
    }
    if (!partnerProfileForm.state) {
      setError('Choose your state or union territory.')
      return
    }
    if (partnerProfileForm.district.trim().length < 2) {
      setError('Enter your district.')
      return
    }
    if ((!member.aadhaarNumberSaved || partnerProfileForm.aadhaarNumber)
      && !aadhaarNumberFormat.test(partnerProfileForm.aadhaarNumber)) {
      setError('Enter a valid 12-digit Aadhaar number.')
      return
    }
    if (profilePhotoFile && profilePhotoFile.size > maxFileSize
      || aadhaarPdfFile && aadhaarPdfFile.size > maxFileSize) {
      setError('Each profile file must be smaller than 10 MB.')
      return
    }
    if (!member.profilePhotoUploaded && !profilePhotoFile) {
      setError('Upload a profile photo to complete your partner profile.')
      return
    }
    if (!member.aadhaarDocumentMode && !aadhaarPdfFile) {
      setError('Upload one Aadhaar PDF containing both sides.')
      return
    }

    const form = new FormData()
    form.append('name', partnerProfileForm.name.trim())
    form.append('phone', partnerProfileForm.phone)
    form.append('state', partnerProfileForm.state)
    form.append('district', partnerProfileForm.district.trim())
    if (partnerProfileForm.aadhaarNumber) form.append('aadhaarNumber', partnerProfileForm.aadhaarNumber)
    if (profilePhotoFile) form.append('profilePhoto', profilePhotoFile)
    if (aadhaarPdfFile) form.append('aadhaarPdf', aadhaarPdfFile)
    setSavingProfile(true)
    try {
      const result = await teamApi.saveProfile(form)
      setMember(result.member)
      setPartnerProfileForm({
        name: result.member.name,
        phone: result.member.phone.replace(/^\+91/, ''),
        state: result.member.state,
        district: result.member.district,
        aadhaarNumber: '',
      })
      setProfilePhotoFile(null)
      setProfilePhotoPreview(null)
      setAadhaarPdfFile(null)
      formElement.reset()
      if (result.member.profileComplete) {
        const readAt = new Date().toISOString()
        const hadUnreadReminder = notifications.some((notification) => notification.kind === 'profile_reminder' && !notification.readAt)
        setNotifications((current) => current.map((notification) => notification.kind === 'profile_reminder' ? { ...notification, readAt } : notification))
        if (hadUnreadReminder) setUnreadNotificationCount((current) => Math.max(0, current - 1))
      }
      setMessage(result.message)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save your partner profile.')
    } finally {
      setSavingProfile(false)
    }
  }

  function renderPayoutDetailsCard() {
    if (!earnings) return null
    return (
      <section className="team-dashboard-card team-payout-card">
        <div className="team-dashboard-card-header">
          <div><h3>{t('Payment details')}</h3><p>{t('Optional. Add bank information here whenever you are ready; it is encrypted and only shared with authorized Dhanvia admins.')}</p></div>
        </div>
        {earnings.payoutDetails.saved && !showPayoutForm && (
          <div className="team-payout-saved">
            <span>{t('Payment details saved securely. Account numbers are hidden for your protection.')}</span>
            <button type="button" onClick={() => setShowPayoutForm(true)}>{t('Update details')}</button>
          </div>
        )}
        {!earnings.payoutDetails.saved && !showPayoutForm && (
          <div className="team-payout-saved">
            <span>{t('No bank details added. This is optional and does not affect lead submission.')}</span>
            <button type="button" onClick={() => setShowPayoutForm(true)}>{t('Add bank details')}</button>
          </div>
        )}
        {showPayoutForm && (
          <form className="team-lead-form team-payout-form" onSubmit={(event) => void savePayoutDetails(event)}>
            <label className="team-field"><span className="team-field-label">{t('Beneficiary name')}</span>
              <input required maxLength={120} value={payoutForm.beneficiaryName} onChange={(event) => setPayoutForm({ ...payoutForm, beneficiaryName: event.target.value })} autoComplete="name" />
            </label>
            <label className="team-field"><span className="team-field-label">{t('Bank account number')}</span>
              <input required inputMode="numeric" pattern="[0-9]{6,20}" maxLength={20} autoComplete="off" value={payoutForm.accountNumber} onChange={(event) => setPayoutForm({ ...payoutForm, accountNumber: event.target.value.replace(/\D/g, '').slice(0, 20) })} />
            </label>
            <label className="team-field"><span className="team-field-label">{t('Bank name')}</span>
              <input required maxLength={100} value={payoutForm.bankName} onChange={(event) => setPayoutForm({ ...payoutForm, bankName: event.target.value })} autoComplete="organization" />
            </label>
            <label className="team-field"><span className="team-field-label">{t('IFSC code')}</span>
              <input required minLength={11} maxLength={11} pattern="[A-Za-z]{4}0[A-Za-z0-9]{6}" autoCapitalize="characters" value={payoutForm.ifsc} onChange={(event) => setPayoutForm({ ...payoutForm, ifsc: event.target.value.toUpperCase().slice(0, 11) })} />
            </label>
            <label className="team-field"><span className="team-field-label">{t('Account type')}</span>
              <select value={payoutForm.accountType} onChange={(event) => setPayoutForm({ ...payoutForm, accountType: event.target.value as TeamPayoutDetailsInput['accountType'] })}>
                <option value="savings">{t('Savings')}</option>
                <option value="current">{t('Current')}</option>
              </select>
            </label>
            <label className="team-field"><span className="team-field-label">{t('Branch')} <span className="team-optional">{t('OPTIONAL')}</span></span>
              <input maxLength={100} value={payoutForm.branch} onChange={(event) => setPayoutForm({ ...payoutForm, branch: event.target.value })} />
            </label>
            <label className="team-field team-field-wide"><span className="team-field-label">{t('UPI ID')} <span className="team-optional">{t('OPTIONAL')}</span></span>
              <input maxLength={201} value={payoutForm.upiId} onChange={(event) => setPayoutForm({ ...payoutForm, upiId: event.target.value })} autoComplete="off" />
            </label>
            <div className="team-form-actions team-field-wide">
              <button className="team-submit" type="submit" disabled={savingPayoutDetails}>{savingPayoutDetails ? t('Saving…') : t('Save payment details')}</button>
              <button className="team-end-task" type="button" onClick={() => { setShowPayoutForm(false); setPayoutForm(emptyPayoutDetails) }} disabled={savingPayoutDetails}>{t('Cancel')}</button>
            </div>
          </form>
        )}
      </section>
    )
  }

  function endTask() {
    setError('')
    setMessage('')
    clearIdentityNumbers()
    setFiles({})
    setManualDocuments([])
    setManualDocumentName('')
    setPendingDocumentFile(null)
    setExistingDocuments([])
    setLead(emptyLead())
    setEditingLeadId(null)
    if (!member) setIdentity({ name: '', email: '', phone: '' })
  }

  function editLead(item: TeamLead) {
    setEditingLeadId(item._id)
    setExistingDocuments(item.documents ?? [])
    setLead({
      name: item.name,
      phone: item.phone.replace(/^\+91/, ''),
      email: item.email ?? '',
      loanType: loanTypes.includes(item.service as LoanType) ? item.service as LoanType : 'Home Loan',
      loanAmount: item.loanAmount == null ? '' : String(item.loanAmount),
      city: item.city ?? '',
      notes: item.notes ?? '',
      loanDetails: item.loanDetails ?? {},
    })
    setFiles({})
    setManualDocuments([])
    setManualDocumentName('')
    setPendingDocumentFile(null)
    clearIdentityNumbers()
    setError('')
    setMessage('')
    navigateToTab('submit')
  }

  async function withdrawLead(item: TeamLead) {
    const confirmed = window.confirm(
      `Withdraw ${item.name}'s referral? It will be removed from your active list and archived for Dhanvia. History is preserved. Only untouched, unprocessed referrals can be withdrawn.`,
    )
    if (!confirmed) return
    setWithdrawingLeadId(item._id)
    setError('')
    setMessage('')
    try {
      const result = await teamApi.withdrawLead(item._id)
      setMessage(result.message)
      await loadLeads()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not withdraw this referral.')
    } finally {
      setWithdrawingLeadId(null)
    }
  }

  function setLoanDetail(id: string, value: string) {
    if (id === 'overview.applicantType' || id === 'overview.businessType') {
      setLead((current) => {
        const loanDetails = { ...current.loanDetails, [id]: value }
        for (const key of Object.keys(loanDetails)) {
          if (key.startsWith('documents.')) delete loanDetails[key]
        }
        return { ...current, loanDetails }
      })
      return
    }
    setLead((current) => ({ ...current, loanDetails: { ...current.loanDetails, [id]: value } }))
  }

  function setRequirement(section: string, field: LoanField, checked: boolean) {
    const requirementKey = `required.${section}.${field.id}`
    const valueKey = `${section}.${field.id}`
    const changesDocumentGroup = section === 'overview' && ['applicantType', 'businessType'].includes(field.id)
    setLead((current) => {
      const loanDetails = { ...current.loanDetails, [requirementKey]: checked ? 'yes' : '' }
      if (!checked) delete loanDetails[valueKey]
      if (changesDocumentGroup) {
        for (const key of Object.keys(loanDetails)) {
          if (key.startsWith('documents.')) delete loanDetails[key]
        }
      }
      return { ...current, loanDetails }
    })
  }

  function addManualDocument() {
    setError('')
    if (!manualDocumentName.trim()) {
      setError('Enter a document name.')
      return
    }
    if (!pendingDocumentFile) {
      setError('Choose an image or PDF for this document.')
      return
    }
    if (pendingDocumentFile.size > maxFileSize) {
      setError('Each document must be smaller than 10 MB.')
      return
    }
    if (Object.keys(files).length >= 8) {
      setError('You can upload up to 8 documents per lead.')
      return
    }
    const key = `custom.${crypto.randomUUID()}`
    setFiles((current) => ({ ...current, [key]: pendingDocumentFile }))
    setManualDocuments((current) => [...current, { key, name: manualDocumentName.trim() }])
    setManualDocumentName('')
    setPendingDocumentFile(null)
  }

  function removeManualDocument(key: string) {
    setFiles((current) => {
      const next = { ...current }
      delete next[key]
      return next
    })
    setManualDocuments((current) => current.filter((document) => document.key !== key))
  }

  async function submitLead(event: FormEvent) {
    event.preventDefault()
    setError('')
    setMessage('')
    if (!editingLeadId && member?.status !== 'approved') {
      setError('Your partner account must be approved before you can submit a lead.')
      return
    }
    if (!editingLeadId && member && !member.profileComplete) {
      setError('Complete your partner profile before submitting a lead.')
      navigateToTab('account')
      return
    }
    if (!indianPhone.test(lead.phone)) {
      setError('Enter a valid 10-digit Indian mobile number for the lead.')
      return
    }
    if (Object.values(files).some((file) => file.size > maxFileSize)) {
      setError('Each document must be smaller than 10 MB.')
      return
    }
    if (!hasPanDocument || !hasAadhaarDocument) {
      setError(t('Upload both a PAN card and an Aadhaar card before submitting this lead.'))
      return
    }
    if (!panNumberFormat.test(panNumber)) {
      setError(t('Enter a PAN number in a valid format, e.g. ABCDE1234F.'))
      return
    }
    if (!aadhaarNumberFormat.test(aadhaarNumber)) {
      setError(t('Enter a valid 12-digit Aadhaar number.'))
      return
    }
    setBusy(true)
    try {
      const input: TeamLeadInput = {
        ...lead,
        name: lead.name.trim(),
        phone: lead.phone.trim(),
        email: lead.email.trim(),
        loanAmount: lead.loanAmount.trim(),
        city: lead.city.trim(),
        notes: lead.notes.trim(),
      }
      const result = editingLeadId
        ? await teamApi.updateLead(editingLeadId, createLeadForm(input, lead.loanType, files, manualDocuments))
        : await teamApi.createLead(createLeadForm(input, lead.loanType, files, manualDocuments))
      setMessage(`${result.message} Reference: ${result.lead.leadId}`)
      navigateToTab('leads')
      setLead(emptyLead())
      setEditingLeadId(null)
      setFiles({})
      setManualDocuments([])
      setManualDocumentName('')
      setPendingDocumentFile(null)
      clearIdentityNumbers()
      setExistingDocuments([])
      await loadLeads()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not submit this lead.')
    } finally {
      setBusy(false)
    }
  }

  const completedLeadCount = leads.filter((item) => ['converted', 'completed'].includes(item.status)).length
  const inProgressLeadCount = leads.filter((item) => item.stage !== 'new' && !['converted', 'completed', 'lost'].includes(item.status)).length
  const pipelineItems = [
    { label: 'New', count: leads.filter((item) => item.stage === 'new').length },
    { label: 'In progress', count: leads.filter((item) => item.stage !== 'new' && !['converted', 'completed', 'lost'].includes(item.status)).length },
    { label: 'Completed', count: completedLeadCount },
    { label: 'Not proceeding', count: leads.filter((item) => item.status === 'lost').length },
  ]
  const pipelineMax = Math.max(1, ...pipelineItems.map((item) => item.count))
  const completedPercentage = leads.length ? Math.round((completedLeadCount / leads.length) * 100) : 0
  const selectedLead = leads.find((item) => item._id === selectedLeadId)

  return (
    <section className={`team-page${member ? ' team-page-account' : ' team-page-auth'}${mobileNavOpen ? ' team-mobile-menu-open' : ''}`} aria-labelledby="team-page-title">
      {toastMessage && (
        <div className="team-submit-toast" role="alert">
          <span>{toastMessage}</span>
          <button type="button" aria-label={t('Dismiss message')} onClick={() => { setError(''); setSessionError('') }}>×</button>
        </div>
      )}
      <div className="team-panel">
        {loadingSession ? (
          <div id="team-page-title" className="team-panel-body team-loading" role="status">Loading your workspace…</div>
        ) : authLoading ? (
          <div className="team-auth-layout">
            <p className="team-auth-loading" role="status" aria-live="polite">{t('Dhanvia loading...')}</p>
          </div>
        ) : member ? (member.status !== 'rejected' ? (
          <div className="team-account-layout">
            <aside className="team-account-sidebar team-account-sidebar-app" aria-label={t('Partner account')}>
              <div className="team-account-brand">
                <div className="team-account-brand-copy"><strong>Dhanvia.</strong><small>{t('PARTNER WORKSPACE')}</small></div>
              </div>
              <div className="team-account-identity" aria-label={`${t('Signed in as')} ${member.name}`}>
                {member.profilePhotoUploaded
                  ? <img className="team-account-avatar" src={teamApi.profileFileUrl('photo')} alt="" />
                  : <span className="team-account-avatar" aria-hidden="true">{member.name.trim().charAt(0).toUpperCase() || 'P'}</span>}
                <span className="team-account-identity-copy"><strong>{member.name}</strong><small>{t('Partner account')}</small></span>
              </div>
              <button
                type="button"
                className={`team-mobile-menu-toggle${mobileNavOpen ? ' is-open' : isMobileMoreActive ? ' is-active' : ''}`}
                aria-expanded={mobileNavOpen}
                aria-controls="team-account-navigation"
                aria-label={t(mobileNavOpen ? 'Close menu' : 'More')}
                onClick={() => setMobileNavOpen((open) => !open)}
              >
                <span aria-hidden="true" />
                <span aria-hidden="true" />
                <span aria-hidden="true" />
              </button>
              <span className="team-sidebar-section-label">{t('WORKSPACE')}</span>
              {mobileNavOpen && <button type="button" className="team-mobile-nav-backdrop" aria-label={t('Close menu')} onClick={() => setMobileNavOpen(false)} />}
              <nav id="team-account-navigation" className={`team-account-nav${mobileNavOpen ? ' is-expanded' : ''}`} aria-label={t('Partner dashboard')}>
                <button type="button" data-mobile-nav="overview" className={accountTab === 'overview' ? 'is-active' : ''} aria-current={accountTab === 'overview' ? 'page' : undefined} onClick={() => navigateToTab('overview')}>
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.8" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.8" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.8" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.8" /></svg>
                  <span>{t('Overview')}</span>
                </button>
                <button type="button" data-mobile-nav="submit" className={accountTab === 'submit' ? 'is-active' : ''} aria-current={accountTab === 'submit' ? 'page' : undefined} onClick={() => navigateToTab('submit')}>
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /><rect x="3" y="3" width="18" height="18" rx="4" stroke="currentColor" strokeWidth="1.6" /></svg>
                  <span>{t('Submit a lead')}</span>
                </button>
                <button type="button" data-mobile-nav="leads" className={accountTab === 'leads' || accountTab === 'leadDetails' ? 'is-active' : ''} aria-current={accountTab === 'leads' || accountTab === 'leadDetails' ? 'page' : undefined} onClick={() => navigateToTab('leads')}>
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="4" y="4" width="16" height="17" rx="2.5" stroke="currentColor" strokeWidth="1.8" /><path d="M8 3v3M16 3v3M8 10h8M8 14h5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
                  <span>{t('My leads')}</span><small>{leads.length}</small>
                </button>
                <button type="button" data-mobile-nav="notifications" className={accountTab === 'notifications' ? 'is-active' : ''} aria-current={accountTab === 'notifications' ? 'page' : undefined} onClick={() => navigateToTab('notifications')}>
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  <span>{t('Notifications')}</span>
                  {unreadNotificationCount > 0 && <small aria-label={`${unreadNotificationCount} ${t('unread updates')}`}>{unreadNotificationCount}</small>}
                </button>
                <button type="button" data-mobile-nav="training" className={accountTab === 'training' ? 'is-active' : ''} aria-current={accountTab === 'training' ? 'page' : undefined} onClick={() => navigateToTab('training')}>
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H20v17H7.5A2.5 2.5 0 0 0 5 21.5v-17Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /><path d="M5 18.5A2.5 2.5 0 0 1 7.5 16H20M9 7h7M9 10.5h7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
                  <span>{t('Training')}</span>
                </button>
                <button type="button" data-mobile-nav="offers" className={accountTab === 'offers' ? 'is-active' : ''} aria-current={accountTab === 'offers' ? 'page' : undefined} onClick={() => navigateToTab('offers')}>
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M20 13 13 20l-9-9V4h7l9 9Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /><circle cx="8" cy="8" r="1.4" fill="currentColor" /></svg>
                  <span>{t('Offers')}</span>
                </button>
                <button type="button" data-mobile-nav="calculator" className={accountTab === 'calculator' ? 'is-active' : ''} aria-current={accountTab === 'calculator' ? 'page' : undefined} onClick={() => navigateToTab('calculator')}>
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2.5" stroke="currentColor" strokeWidth="1.8" /><path d="M8 7h8v3H8zM8 14h2M14 14h2M8 18h2M14 18h2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  <span>{t('Loan calculator')}</span>
                </button>
                <button type="button" data-mobile-nav="eligibility" className={accountTab === 'eligibility' ? 'is-active' : ''} aria-current={accountTab === 'eligibility' ? 'page' : undefined} onClick={() => navigateToTab('eligibility')}>
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3 19 6v5c0 4.5-2.8 7.7-7 10-4.2-2.3-7-5.5-7-10V6l7-3Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /><path d="m9 12 2 2 4-4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  <span>{t('Eligibility checker')}</span>
                </button>
                <button type="button" data-mobile-nav="earnings" className={accountTab === 'earnings' ? 'is-active' : ''} aria-current={accountTab === 'earnings' ? 'page' : undefined} onClick={() => navigateToTab('earnings')}>
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.8" /><path d="M3 9h18M7.5 14h3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
                  <span>{t('Earnings')}</span>
                </button>
                <button type="button" data-mobile-nav="account" className={accountTab === 'account' ? 'is-active' : ''} aria-current={accountTab === 'account' ? 'page' : undefined} onClick={() => navigateToTab('account')}>
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="8" r="3.5" stroke="currentColor" strokeWidth="1.8" /><path d="M4.5 20a7.5 7.5 0 0 1 15 0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
                  <span>{t('Account')}</span>
                </button>
                <button type="button" data-mobile-nav="settings" className={accountTab === 'settings' ? 'is-active' : ''} aria-current={accountTab === 'settings' ? 'page' : undefined} onClick={() => navigateToTab('settings')}>
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z" stroke="currentColor" strokeWidth="1.8" /><path d="m19.4 15 .1.1a1.8 1.8 0 1 1-2.5 2.5l-.1-.1a1.8 1.8 0 0 0-3 .8v.2a1.8 1.8 0 1 1-3.6 0v-.2a1.8 1.8 0 0 0-3-.8l-.1.1a1.8 1.8 0 1 1-2.5-2.5l.1-.1a1.8 1.8 0 0 0-.8-3H4a1.8 1.8 0 1 1 0-3.6h.2a1.8 1.8 0 0 0 .8-3l-.1-.1a1.8 1.8 0 1 1 2.5-2.5l.1.1a1.8 1.8 0 0 0 3-.8V2a1.8 1.8 0 1 1 3.6 0v.2a1.8 1.8 0 0 0 3 .8l.1-.1a1.8 1.8 0 1 1 2.5 2.5l-.1.1a1.8 1.8 0 0 0 .8 3h.2a1.8 1.8 0 1 1 0 3.6H20a1.8 1.8 0 0 0-.6 2.9Z" stroke="currentColor" strokeWidth="1.5" /></svg>
                  <span>{t('Settings')}</span>
                </button>
              </nav>
              <button type="button" className="team-account-logout" onClick={() => void signOut()} disabled={busy}>{t('Sign out')}</button>
            </aside>

            <div className={`team-account-main${accountTab === 'submit' ? ' team-account-main-submit' : ''}${accountTab === 'overview' ? ' team-account-main-overview' : ''}`}>
              <div className={`team-account-heading${accountTab === 'leadDetails' ? ' team-account-heading-details' : ''}${accountTab === 'calculator' ? ' team-account-heading-calculator' : ''}`}>
                <div>
                  {accountTab !== 'overview' && <span className="team-eyebrow">{t('PARTNER WORKSPACE')}</span>}
                  <h2 id="team-page-title">{accountTab === 'overview' ? `${greetingForCurrentTime(language)}, ${member.name}` : accountTab === 'submit' ? t('Submit a lead') : accountTab === 'leads' ? t('My leads') : accountTab === 'notifications' ? t('Notifications') : accountTab === 'training' ? t('Training') : accountTab === 'offers' ? t('Offers') : accountTab === 'calculator' ? t('Loan calculator') : accountTab === 'eligibility' ? t('Quick eligibility check') : accountTab === 'leadDetails' ? t('Referral details') : accountTab === 'earnings' ? t('Earnings') : accountTab === 'settings' ? t('Settings') : t('Account')}</h2>
                  {accountTab !== 'overview' && <p>{accountTab === 'submit' ? t('Share a customer’s loan requirement.') : accountTab === 'leads' ? t('Leads submitted from your partner account.') : accountTab === 'notifications' ? t('Your notification history for lead progress and commissions.') : accountTab === 'training' ? t('Watch the video and review the materials shared by your admin.') : accountTab === 'offers' ? t('Business loan rates and current partner offers.') : accountTab === 'calculator' ? t('Estimate your monthly EMI and total interest for home, personal, and business loans.') : accountTab === 'eligibility' ? t('Compare a quick affordability estimate with key lender criteria.') : accountTab === 'leadDetails' ? t('Review the customer information, documents, and referral history.') : accountTab === 'earnings' ? t('Track your 3% commission on verified disbursed loans and manage payout details.') : accountTab === 'settings' ? t('Manage preferences and review the partner program policy.') : t('Your partner contact details and account status.')}</p>}
                </div>
                {accountTab !== 'submit' && accountTab !== 'overview' && accountTab !== 'settings' && <button type="button" className="team-submit team-dashboard-primary" onClick={() => navigateToTab('submit')} disabled={member.status !== 'approved'}>{t('Submit a lead')}</button>}
              </div>
              {member.status === 'pending' && (
                <section className="team-profile-required-alert team-approval-banner" role="status">
                  <div>
                    <strong>{t('Your partner account is awaiting admin approval.')}</strong>
                    <p>
                      <span className="team-desktop-copy">{t('You can explore the dashboard and complete your profile now. Lead submission will be available after approval and profile completion.')}</span>
                      <span className="team-mobile-copy">{t('Complete your profile; referrals unlock after approval.')}</span>
                    </p>
                  </div>
                  {!member.profileComplete && <button type="button" onClick={() => navigateToTab('account')}>{t('Complete your profile')}</button>}
                </section>
              )}
              {message && <p className="team-alert team-alert-success team-dashboard-message" role="status">{message}</p>}

              {accountTab === 'overview' && (
                <section className="team-dashboard-overview">
                  <div className="team-dashboard-actionbar" aria-label={t('Quick actions')}>
                    <button type="button" className="team-submit team-dashboard-primary" onClick={() => navigateToTab('submit')}>{t('Submit a lead')}</button>
                    <button type="button" className="team-dashboard-action-secondary" onClick={() => navigateToTab('leads')}>{t('View referrals')}</button>
                    <button type="button" className="team-dashboard-action-secondary" onClick={() => navigateToTab('earnings')}>{t('View earnings')}</button>
                  </div>
                  <section className="team-dashboard-card team-overview-progress-card" aria-labelledby="team-overview-progress-heading">
                    <div className="team-dashboard-card-header">
                      <div>
                        <h3 id="team-overview-progress-heading">{t('Your referral progress')}</h3>
                        <p className="team-mobile-summary">
                          <span className="team-desktop-copy">{t('Follow each referral as it moves through the Dhanvia process.')}</span>
                          <span className="team-mobile-copy">{t('Track referrals here.')}</span>
                        </p>
                      </div>
                      <span className="team-overview-count">{leads.length} {t(leads.length === 1 ? 'referral' : 'referrals')}</span>
                    </div>
                    <div className="team-overview-progress-summary"><strong>{completedPercentage}%</strong><span>{t('of your referrals completed')}</span></div>
                    <div className="team-overview-progress-track" role="progressbar" aria-label={t('Completed referrals')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={completedPercentage} aria-valuetext={`${completedLeadCount} ${t('completed out of')} ${leads.length} ${t('referrals')}`}>
                      <span style={{ width: `${completedPercentage}%` }} />
                    </div>
                    <div className="team-overview-progress-meta"><span>{completedLeadCount} {t('completed out of')} {leads.length} {t('referrals')}</span><button type="button" onClick={() => navigateToTab('leads')}>{t('See all referrals')}</button></div>
                    <div className="team-dashboard-stats team-overview-stats">
                      <div><span>{t('Total referrals')}</span><strong>{leads.length}</strong><small>{t('Shared with Dhanvia')}</small></div>
                      <div><span>{t('In progress')}</span><strong>{inProgressLeadCount}</strong><small>{t('Being followed up')}</small></div>
                      <div><span>{t('Completed')}</span><strong>{completedLeadCount}</strong><small>{t('Successfully completed')}</small></div>
                    </div>
                  </section>
                  <section className="team-dashboard-card team-overview-guide" aria-labelledby="team-overview-guide-heading">
                    <div className="team-dashboard-card-header">
                    <div>
                      <h3 id="team-overview-guide-heading">{t('Build your referral network')}</h3>
                      <p className="team-mobile-summary">
                        <span className="team-desktop-copy">{t('Help customers find a loan option that fits their needs.')}</span>
                        <span className="team-mobile-copy">{t('Find loans for customers.')}</span>
                      </p>
                    </div>
                    </div>
                    <div className="team-overview-guide-content">
                      <div className="team-overview-illustration" aria-hidden="true">
                        <svg viewBox="0 0 48 48" fill="none">
                          <path d="M14 8h14l7 7v11M28 8v8h8M14 8a3 3 0 0 0-3 3v26a3 3 0 0 0 3 3h12" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                          <path d="M18 22h10M18 28h7M32 29v13M25.5 35.5h13" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                        </svg>
                      </div>
                      <div>
                        <h4>
                          <span className="team-desktop-copy">{t('Start with a customer who needs financing')}</span>
                          <span className="team-mobile-copy">{t('Refer a customer')}</span>
                        </h4>
                        <p>
                          <span className="team-desktop-copy">{t('Share their loan requirements and contact details securely, then follow progress from your referrals page.')}</span>
                          <span className="team-mobile-copy">{t('Share loan needs securely; track progress here.')}</span>
                        </p>
                      </div>
                    </div>
                    <button type="button" className="team-overview-wide-action" onClick={() => navigateToTab('submit')}>{t('Submit a customer referral')}</button>
                    <div className="team-overview-tip">
                      <strong>{t('Partner tip')}</strong>
                      <span>
                        <span className="team-desktop-copy">{t('Get the customer’s permission before sharing their details, and make sure the information is accurate.')}</span>
                        <span className="team-mobile-copy">{t('Get permission before sharing customer details.')}</span>
                      </span>
                    </div>
                  </section>
                  <section className="team-overview-commission" aria-label={t('Commission information')}>
                    <div className="team-overview-commission-mark" aria-hidden="true">3%</div>
                    <div>
                      <strong>
                        <span className="team-desktop-copy">{t('Know where your commission stands')}</span>
                        <span className="team-mobile-copy">{t('Your commission')}</span>
                      </strong>
                      <p>
                        <span className="team-desktop-copy">{t('Eligible partners earn 3% of the verified disbursed loan amount. View review and payout updates in Earnings.')}</span>
                        <span className="team-mobile-copy">{t('Earn 3% on verified disbursed loans. Track payouts here.')}</span>
                      </p>
                    </div>
                    <button type="button" onClick={() => navigateToTab('earnings')}>{t('View earnings')}</button>
                  </section>
                  <div className="team-dashboard-lower">
                    <section className="team-dashboard-card team-recent-leads">
                      <div className="team-dashboard-card-header"><div><h3>{t('Recent referrals')}</h3><p>{t('Your latest submitted customer leads')}</p></div><button type="button" onClick={() => navigateToTab('leads')}>{t('View all')}</button></div>
                      {leads.length === 0 ? (
                        <p className="team-empty">
                          <span className="team-desktop-copy">{t('No referrals yet. Submit a lead to see its progress here.')}</span>
                          <span className="team-mobile-copy">{t('No referrals yet.')}</span>
                        </p>
                      ) : <TeamLeadTable language={language} leads={leads.slice(0, 5)} onViewDetails={openLeadDetails} onEdit={editLead} onWithdraw={withdrawLead} withdrawingLeadId={withdrawingLeadId} />}
                    </section>
                    <section className="team-dashboard-card team-pipeline-card">
                      <div className="team-dashboard-card-header"><div><h3>{t('Referral pipeline')}</h3><p>{t('Current status of your leads')}</p></div></div>
                      <div className="team-pipeline-list">
                        {pipelineItems.map((item) => (
                          <div className="team-pipeline-item" key={item.label}>
                            <div><span>{t(item.label)}</span><strong>{item.count}</strong></div>
                            <div className="team-pipeline-track"><i style={{ width: `${(item.count / pipelineMax) * 100}%` }} /></div>
                          </div>
                        ))}
                      </div>
                    </section>
                  </div>
                </section>
              )}

              {accountTab === 'notifications' && (
                <section className="team-dashboard-card team-notification-history" aria-labelledby="team-notification-heading">
                  <div className="team-dashboard-card-header">
                    <div><h3 id="team-notification-heading">{t('Lead updates')}</h3><p>{t('Your notification history for lead progress and commissions.')}</p></div>
                    {unreadNotificationCount > 0 && <span className="team-unread-badge">{unreadNotificationCount} {t('unread')}</span>}
                  </div>
                  {notifications.length === 0 ? <p className="team-empty">{t('No updates yet. Status changes will appear here.')}</p> : (
                    <ul className="team-notification-list">
                      {notifications.map((notification) => (
                        <li key={notification.id} className={notification.readAt ? '' : 'is-unread'}>
                          <div>
                            <strong>{notification.title}</strong>
                            <small>{notification.kind === 'profile_reminder' ? t('Profile reminder') : notification.lead ? `${notification.lead.leadId} · ${notification.lead.name}` : t('Partner update')}</small>
                            <p>{notification.message}</p>
                            <time dateTime={notification.createdAt}>{formatDate(notification.createdAt)}</time>
                          </div>
                          {notification.readAt ? <span className="team-notification-read">{t('Read')}</span> : (
                            <button type="button" onClick={() => void markNotificationRead(notification)}>{t('Mark read')}</button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                  {notificationPage < notificationTotalPages && (
                    <button className="team-notification-more" type="button" onClick={() => void loadMoreNotifications()} disabled={loadingMoreNotifications}>
                      {loadingMoreNotifications ? t('Loading…') : t('Load older updates')}
                    </button>
                  )}
                </section>
              )}

              {accountTab === 'training' && (
                <TeamTrainingLibrary
                  items={trainingItems}
                  loading={loadingTraining}
                  error={trainingError}
                  translate={t}
                />
              )}

              {accountTab === 'offers' && (
                <PartnerOffers
                  translate={t}
                  onCalculateBusinessLoan={() => {
                    changeCalculatorLoanType('Business Loan')
                    navigateToTab('calculator')
                  }}
                  onOpenEligibility={() => navigateToTab('eligibility')}
                  onViewEarnings={() => navigateToTab('earnings')}
                />
              )}

              {accountTab === 'calculator' && (
                <section className="team-loan-calculator">
                  <LoanCalculatorContent
                    loanType={calculatorLoanType}
                    amount={calculatorAmount}
                    annualRate={calculatorRate}
                    months={calculatorMonths}
                    results={calculatorResults}
                    language={language}
                    onLoanTypeChange={changeCalculatorLoanType}
                    onAmountChange={setCalculatorAmount}
                    onRateChange={setCalculatorRate}
                    onMonthsChange={setCalculatorMonths}
                  />
                </section>
              )}

              {accountTab === 'eligibility' && (
                <section className="team-eligibility-checker">
                  <div className="team-calculator-type-switch team-eligibility-type-switch" role="group" aria-label={t('Choose loan type')}>
                    {loanTypes.map((type) => (
                      <button key={type} type="button" className={eligibilityLoanType === type ? 'is-selected' : ''} aria-pressed={eligibilityLoanType === type} onClick={() => changeEligibilityLoanType(type)}>
                        {t(type)}
                      </button>
                    ))}
                  </div>
                  <p className="team-eligibility-disclaimer">{t('This is an indicative screen using an illustrative 50% income/profit repayment-capacity assumption, not a lender decision or loan approval.')}</p>
                  <form className="team-dashboard-card team-eligibility-form" onSubmit={(event) => { event.preventDefault(); setEligibilityChecked(true) }}>
                    <label className="team-field">
                      <span className="team-field-label">{t('Age')}</span>
                      <input type="number" min={18} max={80} required value={eligibilityForm.age} onChange={(event) => updateEligibilityField('age', Math.min(80, Math.max(18, Number(event.target.value) || 18)))} />
                    </label>
                    {eligibilityLoanType === 'Home Loan' && (
                      <label className="team-field">
                        <span className="team-field-label">{t('Income type')}</span>
                        <select value={eligibilityForm.homeIncomeType} onChange={(event) => updateEligibilityField('homeIncomeType', event.target.value as EligibilityForm['homeIncomeType'])}>
                          <option value="salaried">{t('Salaried')}</option>
                          <option value="self_employed">{t('Self-employed')}</option>
                          <option value="nri">{t('NRI')}</option>
                        </select>
                      </label>
                    )}
                    {eligibilityLoanType !== 'Home Loan' && (
                      <label className="team-field">
                        <span className="team-field-label">{t('Loan amount')}</span>
                        <div className="team-money-input"><span>₹</span><input type="number" min={eligibilityLoanType === 'Business Loan' ? 300000 : 10000} max={eligibilityLoanCeiling} step={10000} required value={eligibilityForm.loanAmount} onChange={(event) => updateEligibilityField('loanAmount', Math.min(eligibilityLoanCeiling, Math.max(eligibilityLoanType === 'Business Loan' ? 300000 : 10000, Number(event.target.value) || 0)))} /></div>
                      </label>
                    )}
                    {eligibilityLoanType === 'Business Loan' ? (
                      <label className="team-field">
                        <span className="team-field-label">{t('Monthly business profit')}</span>
                        <div className="team-money-input"><span>₹</span><input type="number" min={0} required value={eligibilityForm.monthlyBusinessProfit} onChange={(event) => updateEligibilityField('monthlyBusinessProfit', Math.max(0, Number(event.target.value) || 0))} /></div>
                      </label>
                    ) : (
                      <label className="team-field">
                        <span className="team-field-label">{t(eligibilityLoanType === 'Home Loan' ? 'Gross monthly income (NRI: enter net income)' : 'Monthly net income')}</span>
                        <div className="team-money-input"><span>₹</span><input type="number" min={0} required value={eligibilityForm.monthlyIncome} onChange={(event) => updateEligibilityField('monthlyIncome', Math.max(0, Number(event.target.value) || 0))} /></div>
                      </label>
                    )}
                    <label className="team-field">
                      <span className="team-field-label">{t('Existing monthly obligations')}</span>
                      <div className="team-money-input"><span>₹</span><input type="number" min={0} required value={eligibilityForm.monthlyObligations} onChange={(event) => updateEligibilityField('monthlyObligations', Math.max(0, Number(event.target.value) || 0))} /></div>
                    </label>
                    <label className="team-field">
                      <span className="team-field-label">{t('Annual interest rate')}</span>
                      <div className="team-money-input"><input type="number" min={0} max={30} step={0.05} required value={eligibilityForm.annualRate} onChange={(event) => updateEligibilityField('annualRate', Math.min(30, Math.max(0, Number(event.target.value) || 0)))} /><span>%</span></div>
                    </label>
                    <label className="team-field">
                      <span className="team-field-label">{t('Tenure (months)')}</span>
                      <input type="number" min={1} max={eligibilityLoanType === 'Home Loan' ? 360 : eligibilityLoanType === 'Personal Loan' ? 72 : 60} required value={eligibilityForm.tenureMonths} onChange={(event) => updateEligibilityField('tenureMonths', Math.min(eligibilityLoanType === 'Home Loan' ? 360 : eligibilityLoanType === 'Personal Loan' ? 72 : 60, Math.max(1, Number(event.target.value) || 1)))} />
                    </label>

                    {eligibilityLoanType === 'Personal Loan' && (
                      <>
                        <label className="team-field">
                          <span className="team-field-label">{t('Salary profile')}</span>
                          <select value={eligibilityForm.salaryCategory} onChange={(event) => updateEligibilityField('salaryCategory', event.target.value as EligibilityForm['salaryCategory'])}>
                            <option value="other_bank_salary">Salary account at another bank</option>
                            <option value="this_bank_salary">Salary account at this bank</option>
                            <option value="bank_employee">Bank employee</option>
                          </select>
                        </label>
                        <label className="team-field">
                          <span className="team-field-label">{t('Work experience (years)')}</span>
                          <input type="number" min={0} max={60} step={0.5} required value={eligibilityForm.workExperienceYears} onChange={(event) => updateEligibilityField('workExperienceYears', Math.min(60, Math.max(0, Number(event.target.value) || 0)))} />
                        </label>
                        <label className="team-field">
                          <span className="team-field-label">{t('Employer type')}</span>
                          <select value={eligibilityForm.employerType} onChange={(event) => updateEligibilityField('employerType', event.target.value as EligibilityForm['employerType'])}>
                            <option>MNC</option><option>Public limited</option><option>Private limited</option><option>Other</option>
                          </select>
                        </label>
                        <label className="team-field">
                          <span className="team-field-label">{t('Education')}</span>
                          <select value={eligibilityForm.qualification} onChange={(event) => updateEligibilityField('qualification', event.target.value as EligibilityForm['qualification'])}>
                            <option>Graduation</option><option>Diploma</option><option>Other</option>
                          </select>
                        </label>
                        <label className="team-field">
                          <span className="team-field-label">CIBIL score</span>
                          <input type="number" min={300} max={900} required value={eligibilityForm.creditScore} onChange={(event) => updateEligibilityField('creditScore', Math.min(900, Math.max(300, Number(event.target.value) || 300)))} />
                        </label>
                      </>
                    )}

                    {eligibilityLoanType === 'Business Loan' && (
                      <>
                        <label className="team-field">
                          <span className="team-field-label">{t('Years in business')}</span>
                          <input type="number" min={0} max={100} step={0.5} required value={eligibilityForm.businessYears} onChange={(event) => updateEligibilityField('businessYears', Math.min(100, Math.max(0, Number(event.target.value) || 0)))} />
                        </label>
                        <label className="team-field">
                          <span className="team-field-label">{t('Annual turnover')}</span>
                          <div className="team-money-input"><span>₹</span><input type="number" min={0} required value={eligibilityForm.annualTurnover} onChange={(event) => updateEligibilityField('annualTurnover', Math.max(0, Number(event.target.value) || 0))} /></div>
                        </label>
                        <label className="team-field">
                          <span className="team-field-label">{t('Profitable years')}</span>
                          <input type="number" min={0} max={100} step={0.5} required value={eligibilityForm.profitableYears} onChange={(event) => updateEligibilityField('profitableYears', Math.min(100, Math.max(0, Number(event.target.value) || 0)))} />
                        </label>
                        <label className="team-field">
                          <span className="team-field-label">{t('Business constitution')}</span>
                          <select value={eligibilityForm.businessConstitution} onChange={(event) => updateEligibilityField('businessConstitution', event.target.value as EligibilityForm['businessConstitution'])}>
                            <option>Sole proprietor</option><option>Partnership firm</option><option>Private limited company</option><option>Trust</option><option>LLP</option><option>Other</option>
                          </select>
                        </label>
                        <label className="team-field">
                          <span className="team-field-label">{t('Business sector')}</span>
                          <select value={eligibilityForm.businessSector} onChange={(event) => updateEligibilityField('businessSector', event.target.value as EligibilityForm['businessSector'])}>
                            <option>Manufacturing</option><option>Trading</option><option>Services</option><option>Other</option>
                          </select>
                        </label>
                      </>
                    )}
                    <div className="team-form-actions team-field-wide">
                      <button className="team-submit" type="submit">{t('Check eligibility')}</button>
                    </div>
                  </form>

                  {eligibilityChecked && (
                    <section className="team-dashboard-card team-eligibility-result" aria-live="polite">
                      <div className="team-dashboard-card-header">
                        <div><h3>{t(eligibilitySummary)}</h3><p>{t('Estimated eligible loan amount')}: <strong>{formatInr(estimatedEligibleAmount, language)}</strong></p></div>
                      </div>
                      <ul className="team-eligibility-checks">
                        {eligibilityChecks.map((check) => (
                          <li key={check.label}>
                            <span className={`team-eligibility-status is-${check.status}`}>{t(check.status === 'met' ? 'Meets' : check.status === 'review' ? 'Review' : 'Not met')}</span>
                            <div><strong>{t(check.label)}</strong><small>{t(check.detail)}</small></div>
                          </li>
                        ))}
                      </ul>
                      <p className="team-calculator-disclaimer">{t('This quick check uses an illustrative 50% income/profit repayment-capacity assumption. It is not a lender decision or loan approval.')}</p>
                    </section>
                  )}

                  <section className="team-dashboard-card team-eligibility-information">
                    <h3>{t('Eligibility criteria and documents')}</h3>
                    {eligibilityLoanType === 'Home Loan' && (
                      <>
                        <h4>{t('What is Home Loan Eligibility?')}</h4>
                        <p>{t('Home loan eligibility is the lender’s assessment of whether an applicant can qualify for and repay a requested loan. It commonly considers age, income and financial position, credit history and score, existing liabilities, and property details.')}</p>
                        <h4>{t('Illustration: how much loan could I avail?')}</h4>
                        <p>{t('The supplied bank illustration describes a 30-year-old earning ₹30,000 gross per month as potentially eligible for about ₹20.49 lakh at 6.90% for 30 years, assuming no other loan obligations. This is only an illustration based on its stated assumptions, not a current offer or promise of approval.')}</p>
                        <h4>{t('How is Home Loan eligibility calculated?')}</h4>
                        <p>{t('Income and repayment capacity are central. The lender also considers age and remaining working years, financial position, credit record and score, other EMIs, and the property’s legal, technical, and valuation checks.')}</p>
                        <h4>{t('Home Loan Eligibility Criteria')}</h4>
                        <ul>
                          <li>{t('The supplied criteria list an applicant age of 21–65 for salaried and self-employed applicants; the maximum term is generally 30 years and subject to age at maturity.')}</li>
                          <li>{t('The supplied minimums are ₹10,000 monthly salary for salaried applicants or ₹2 lakh annual business income for self-employed applicants.')}</li>
                          <li>{t('Present and expected future income, financial position, and ability to repay affect the eligible amount.')}</li>
                          <li>{t('A clean credit history is helpful. Credit score and outstanding loans or credit-card dues are considered.')}</li>
                          <li>{t('The planning guide also recommends stable, verifiable income, commonly 1–2 years of job experience or 2–3 years in business, recent bank statements, and 2–3 years of ITRs for self-employed applicants; lender requirements vary.')}</li>
                        </ul>
                        <h4>{t('Ways to strengthen eligibility')}</h4>
                        <ul>
                          <li>{t('An earning family member may be considered as a co-applicant, subject to lender rules.')}</li>
                          <li>{t('Ask about a structured repayment plan and disclose reliable additional income and variable salary components.')}</li>
                          <li>{t('Maintain steady income, regular savings, and investments; correct errors in the credit report and repay existing short-term debts where possible.')}</li>
                        </ul>
                        <h4>{t('How to use this Home Loan checker')}</h4>
                        <ul>
                          <li>{t('Enter gross monthly income; the supplied bank guidance says NRIs should enter net income.')}</li>
                          <li>{t('Choose the term in months (up to 30 years) and enter an annual interest-rate assumption.')}</li>
                          <li>{t('Enter existing monthly EMIs and obligations. A longer term can increase the affordability estimate, but also increases total interest.')}</li>
                          <li>{t('The result is a planning estimate using the assumptions shown; lenders use their own calculations and document/property checks.')}</li>
                        </ul>
                        <p>{t('Typical documents include identity/address proof, salary slips or Form 16, bank statements, self-employed ITRs/financials, existing loan statements, and property title/sale documents, approved plans, and tax records as applicable.')}</p>
                      </>
                    )}
                    {eligibilityLoanType === 'Personal Loan' && (
                      <>
                        <ul>
                          <li>{t('Some bank criteria list applicant age 21–60 and graduation or diploma.')}</li>
                          <li>{t('Example monthly net income minimums from the supplied criteria: ₹20,000 for bank employees, ₹25,000 for salary-account holders at that bank, and ₹30,000 for other salary-account holders. These amounts vary by bank.')}</li>
                          <li>{t('Salaried applicants should have at least 1 year of work experience with an MNC, public limited or private limited company.')}</li>
                          <li>{t('A CIBIL score of 750+ is generally considered good; existing debts and debt-to-income ratio also matter.')}</li>
                          <li>{t('Published product information describes loans up to ₹1 crore, tenure up to 72 months, and rates starting at 10.99% p.a.; the offered amount, rate, and approval depend on lender assessment.')}</li>
                        </ul>
                        <p><strong>{t('Typical documents')}:</strong> {t('Identity and address proof (such as Aadhaar/PAN or utility bills), plus income proof such as salary slips and bank statements.')}</p>
                        <p>{t('The lender page states a target decision timeline of 7 working days after a complete application and required documents are received; requests for clarification can extend this.')}</p>
                      </>
                    )}
                    {eligibilityLoanType === 'Business Loan' && (
                      <>
                        <h4>{t('Listed eligibility')}</h4>
                        <ul>
                          <li>{t('At least 3 years in business and annual turnover of ₹40 lakh or more.')}</li>
                          <li>{t('At least 1 profitable year.')}</li>
                          <li>{t('Sole proprietors, partnership firms, private limited companies, trusts and LLPs in manufacturing, trading or services are listed.')}</li>
                          <li>{t('Applicant age starts at 25 and should not exceed 65 at loan maturity.')}</li>
                        </ul>
                        <h4>{t('Fees and charges')}</h4>
                        <ul>
                          <li>{t('Processing fee up to 2% of the facility amount, plus GST.')}</li>
                          <li>{t('Documentation fee listed as ₹3,500 plus GST below ₹10 lakh, and ₹6,000 plus GST above ₹10 lakh. Confirm the exact fee at ₹10 lakh and check for other applicable charges.')}</li>
                        </ul>
                        <p>{t('Other facility charges may apply. The published schedule also describes overdue-payment penalties, foreclosure/closure charges, and non-utilisation charges; the applicable amount depends on the product, borrower category, and sanction terms.')}</p>
                        <h4>{t('Documents to prepare')}</h4>
                        <ul>
                          <li>{t('KYC: e-KYC Aadhaar, voter ID, driving licence or passport for identity/address proof.')}</li>
                          <li>{t('Business vintage: proof of at least 3 years’ continuity, such as Udyam, GST registration, incorporation certificate, or Shop Act licence.')}</li>
                          <li>{t('Ownership proof may include a registered agreement, recent electricity or maintenance bill, municipal tax bill, or share certificate.')}</li>
                          <li>{t('Entity documents vary: MOA/AOA for a company, partnership deed for a firm, or GST registration for a sole proprietorship.')}</li>
                          <li>{t('Additional documents may be requested for the chosen loan programme.')}</li>
                        </ul>
                        <h4>{t('Product highlights')}</h4>
                        <p>{t('Product information describes collateral-free options, streamlined processing, flexible repayment, limited paperwork, and doorstep service. The eligibility page lists ₹3 lakh–₹1 crore; other product pages publish higher or scheme-specific limits, so the final limit depends on the product and lender assessment.')}</p>
                      </>
                    )}
                  </section>
                </section>
              )}

              {accountTab === 'earnings' && (
                <section className="team-earnings">
                  {member.status !== 'approved'
                    ? <p className="team-approval-pending-note">{t('Earnings and payout details will be available after your partner account is approved.')}</p>
                    : loadingEarnings ? <div className="team-list-loading" role="status">{t('Loading your earnings…')}</div> : earnings && (
                    <>
                      <div className="team-dashboard-stats team-earnings-stats">
                        <div><span>{t('Total earnings')}</span><strong>{formatInr(earnings.summary.totalEarned, language)}</strong><small>{t('Pending, approved and paid')}</small></div>
                        <div><span>{t('Pending commission')}</span><strong>{formatInr(earnings.summary.pending, language)}</strong><small>{t('Waiting for admin review')}</small></div>
                        <div><span>{t('Approved commission')}</span><strong>{formatInr(earnings.summary.approved, language)}</strong><small>{t('Approved, not yet paid')}</small></div>
                        <div><span>{t('Paid commission')}</span><strong>{formatInr(earnings.summary.totalPaid, language)}</strong><small>{t('Recorded payouts')}</small></div>
                      </div>
                      <section className="team-dashboard-card team-payout-card">
                        <div className="team-dashboard-card-header">
                          <div><h3>{t('Payment details')}</h3><p>{t('Bank details are optional and can be added or updated in your Account section.')}</p></div>
                        </div>
                        <button className="team-dashboard-action-secondary" type="button" onClick={() => navigateToTab('account')}>{t('Manage payment details')}</button>
                      </section>
                      <section className="team-dashboard-card team-commission-history">
                        <div className="team-dashboard-card-header"><div><h3>{t('Commission history')}</h3><p>{t('3% of the verified loan amount disbursed; every review and payout is recorded here.')}</p></div></div>
                        {earnings.commissions.length === 0 ? <p className="team-empty">{t('No commissions recorded yet. A completed referral will appear here after Dhanvia verifies the disbursed amount.')}</p> : (
                          <div className="team-commission-list">
                            {earnings.commissions.map((commission) => (
                              <article className="team-commission-item" key={commission.id}>
                                <div>
                                  <strong>{commission.lead?.name ?? t('Referral')}</strong>
                                  <span>{commission.lead?.leadId ?? t('Lead')} · {commission.lead?.service ?? t('Loan')} · {t('Disbursed')} {formatInr(commission.disbursedAmount, language)}</span>
                                  {commission.rejectionReason && <small className="team-commission-reason">{t('Reason')}: {commission.rejectionReason}</small>}
                                </div>
                                <div className="team-commission-value">
                                  <strong>{formatInr(commission.commissionAmount, language)}</strong>
                                  <span className={`team-commission-status is-${commission.status}`}>{commissionStatusLabel(commission.status, language)}</span>
                                  <small>{t('Verified')} {formatDate(commission.verifiedAt)}</small>
                                  {commission.approvedAt && <small>{t('Approved')} {formatDate(commission.approvedAt)}</small>}
                                  {commission.rejectedAt && <small>{t('Rejected')} {formatDate(commission.rejectedAt)}</small>}
                                  {commission.paidAt && <small>{t('Paid')} {formatDate(commission.paidAt)}</small>}
                                  {commission.paymentReference && <small>{t('Payment reference')}: {commission.paymentReference}</small>}
                                </div>
                              </article>
                            ))}
                          </div>
                        )}
                      </section>
                    </>
                  )}
                </section>
              )}

              {accountTab === 'account' && (
                <div className="team-account-sections">
                  <section className="team-dashboard-card team-account-details-card">
                    <div className="team-dashboard-card-header">
                      <div><h3>{t('Partner account')}</h3><p>{t('Contact details associated with this account.')}</p></div>
                      <div className="team-account-card-actions">
                        <span className={`team-profile-status${member.status === 'approved' ? '' : ' is-pending'}`}><i /> {t(member.status === 'approved' ? 'Approved' : 'Pending review')}</span>
                        <button type="button" className="team-account-signout" onClick={() => void signOut()} disabled={busy}>{t('Sign out')}</button>
                      </div>
                    </div>
                    <dl className="team-account-details-list">
                      <div><dt>{t('Name')}</dt><dd>{member.name}</dd></div>
                      <div><dt>{t('Email')}</dt><dd>{member.email}</dd></div>
                      <div><dt>{t('Mobile')}</dt><dd>{member.phone}</dd></div>
                      {member.state && <div><dt>{t('State')}</dt><dd>{member.state}</dd></div>}
                      {member.district && <div><dt>{t('District')}</dt><dd>{member.district}</dd></div>}
                      <div><dt>{t('Account status')}</dt><dd>{t(member.status === 'approved' ? 'Approved' : 'Pending review')}</dd></div>
                    </dl>
                  </section>

                  <section className="team-dashboard-card team-partner-profile-card">
                    <div className="team-dashboard-card-header">
                      <div><h3>{t('Partner profile')}</h3><p>{t('Complete your contact, state, and identity details before submitting leads.')}</p></div>
                      <span className={`team-profile-status${member.profileComplete ? '' : ' is-incomplete'}`}><i /> {member.profileComplete ? t('Complete') : t('Incomplete')}</span>
                    </div>
                    <div className="team-profile-photo-row">
                      <button type="button" className="team-profile-photo-button" aria-label={t('Change profile photo')} onClick={() => profilePhotoInputRef.current?.click()}>
                        {profilePhotoPreview
                          ? <img className="team-profile-photo" src={profilePhotoPreview} alt="" />
                          : member.profilePhotoUploaded
                            ? <img className="team-profile-photo" src={teamApi.profileFileUrl('photo')} alt="" />
                            : <span className="team-profile-photo team-profile-photo-placeholder" aria-hidden="true">{member.name.trim().charAt(0).toUpperCase() || 'P'}</span>}
                        <span className="team-profile-photo-edit" aria-hidden="true">
                          <svg viewBox="0 0 24 24" fill="none"><path d="M4 8h3l1.5-2h7L17 8h3v11H4V8Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /><circle cx="12" cy="13" r="3.2" stroke="currentColor" strokeWidth="1.8" /></svg>
                        </span>
                      </button>
                      <div>
                        <strong>{profilePhotoFile ? t('Profile photo selected') : member.profilePhotoUploaded ? t('Profile photo added') : t('Profile photo needed')}</strong>
                        <small>{t('JPEG, PNG, WebP or HEIC · up to 10 MB')}</small>
                      </div>
                    </div>
                    <p className="team-profile-document-status">
                      <strong>{t('Aadhaar card')}:</strong> {member.aadhaarPdfUploaded
                        ? t('PDF containing both sides uploaded')
                        : member.aadhaarDocumentMode === 'front_back'
                          ? t('Front and back images uploaded')
                          : member.aadhaarFrontUploaded
                            ? t('Front image uploaded; add the back image')
                            : member.aadhaarBackUploaded
                              ? t('Back image uploaded; add the front image')
                              : t('Not uploaded')}
                    </p>
                    <form className="team-lead-form team-profile-form" onSubmit={(event) => void savePartnerProfile(event)}>
                      <label className="team-field">
                        <span className="team-field-label">{t('Full name')} <span className="team-required" aria-hidden="true">*</span></span>
                        <input required minLength={2} maxLength={120} autoComplete="name" value={partnerProfileForm.name} onChange={(event) => setPartnerProfileForm({ ...partnerProfileForm, name: event.target.value })} />
                      </label>
                      <label className="team-field">
                        <span className="team-field-label">{t('Mobile number')} <span className="team-required" aria-hidden="true">*</span></span>
                        <div className="team-phone-input"><span>+91</span><input required inputMode="numeric" pattern="[6-9][0-9]{9}" maxLength={10} autoComplete="tel-national" value={partnerProfileForm.phone} onChange={(event) => setPartnerProfileForm({ ...partnerProfileForm, phone: event.target.value.replace(/\D/g, '').slice(0, 10) })} /></div>
                      </label>
                      <label className="team-field">
                        <span className="team-field-label">{t('Verified Gmail account')} <span className="team-required" aria-hidden="true">*</span></span>
                        <input type="email" value={member.email} readOnly aria-required="true" aria-describedby="team-profile-email-note" />
                        <small id="team-profile-email-note" className="team-form-note team-profile-hint">{t('This is the Google account used to sign in and cannot be changed here.')}</small>
                      </label>
                      <label className="team-field">
                        <span className="team-field-label">{t('State / Union territory')} <span className="team-required" aria-hidden="true">*</span></span>
                        <select required value={partnerProfileForm.state} onChange={(event) => setPartnerProfileForm({ ...partnerProfileForm, state: event.target.value })}>
                          <option value="">{t('Select state or union territory')}</option>
                          {indianStates.map((state) => <option key={state} value={state}>{t(state)}</option>)}
                        </select>
                      </label>
                      <label className="team-field">
                        <span className="team-field-label">{t('District')} <span className="team-required" aria-hidden="true">*</span></span>
                        <input required minLength={2} maxLength={100} autoComplete="address-level2" value={partnerProfileForm.district} onChange={(event) => setPartnerProfileForm({ ...partnerProfileForm, district: event.target.value })} placeholder={t('Enter your district')} />
                      </label>
                      <label className="team-field">
                        <span className="team-field-label">{t('Aadhaar number')} {!member.aadhaarNumberSaved && <span className="team-required" aria-hidden="true">*</span>}</span>
                        <input
                          required={!member.aadhaarNumberSaved}
                          type="password"
                          inputMode="numeric"
                          autoComplete="off"
                          maxLength={14}
                          value={formatAadhaarNumber(partnerProfileForm.aadhaarNumber)}
                          onChange={(event) => setPartnerProfileForm({ ...partnerProfileForm, aadhaarNumber: event.target.value.replace(/\D/g, '').slice(0, 12) })}
                          placeholder={member.aadhaarNumberSaved ? t('Saved securely; leave blank to keep it') : '0000 0000 0000'}
                        />
                        {partnerProfileForm.aadhaarNumber.length === 12 && (
                          <small className={aadhaarNumberFormat.test(partnerProfileForm.aadhaarNumber) ? 'team-number-valid' : 'team-number-invalid'} aria-live="polite">
                            {aadhaarNumberFormat.test(partnerProfileForm.aadhaarNumber) ? t('Aadhaar format looks valid') : t('Enter a valid 12-digit Aadhaar number.')}
                          </small>
                        )}
                        <small className="team-form-note team-profile-hint">{member.aadhaarNumberSaved
                          ? t('Your Aadhaar number is encrypted and never displayed. Enter a new number only if you need to replace it.')
                          : t('Your number is encrypted before it is saved and is never displayed after saving.')}</small>
                      </label>
                      <label className="team-field">
                        <span className="team-field-label">{t('Profile photo')} {!member.profilePhotoUploaded && <span className="team-required" aria-hidden="true">*</span>}</span>
                        <input ref={profilePhotoInputRef} required={!member.profilePhotoUploaded} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" capture="user" onChange={(event) => {
                          const file = event.currentTarget.files?.[0] ?? null
                          setProfilePhotoFile(file)
                          setProfilePhotoPreview(file ? URL.createObjectURL(file) : null)
                        }} />
                        {profilePhotoFile && <small className="team-form-note">{profilePhotoFile.name}</small>}
                      </label>
                      <div className="team-field team-field-wide">
                        <span className="team-field-label team-profile-document-copy">{t('Aadhaar card')}</span>
                        <p className="team-form-note team-profile-document-copy">{t('Upload one PDF containing both sides. Aadhaar documents are encrypted before storage.')}</p>
                      </div>
                      <label className="team-field">
                        <span className="team-field-label">{t('Aadhaar PDF (both sides)')} {!member.aadhaarDocumentMode && <span className="team-required" aria-hidden="true">*</span>}</span>
                        <input required={!member.aadhaarDocumentMode} type="file" accept="application/pdf,.pdf" onChange={(event) => setAadhaarPdfFile(event.currentTarget.files?.[0] ?? null)} />
                        {aadhaarPdfFile && <small className="team-form-note">{aadhaarPdfFile.name}</small>}
                      </label>
                      <div className="team-form-actions team-field-wide">
                        <button className="team-submit" type="submit" disabled={savingProfile}>{savingProfile ? t('Saving…') : t('Save profile')}</button>
                      </div>
                    </form>
                  </section>

                  {member.status !== 'approved'
                    ? <p className="team-approval-pending-note">{t('Bank and payout settings will be available after your partner account is approved.')}</p>
                    : loadingEarnings
                      ? <div className="team-list-loading" role="status">{t('Loading payment settings…')}</div>
                      : renderPayoutDetailsCard()}
                </div>
              )}

              {accountTab === 'settings' && (
                <div className="team-settings-stack">
                  <section className="team-dashboard-card team-language-settings">
                    <div className="team-dashboard-card-header">
                      <div><h3>{t('Language')}</h3><p>{t('Choose the language for your partner dashboard.')}</p></div>
                    </div>
                    <label className="team-field">
                      <span className="team-field-label">{t('Language')}</span>
                      <select value={language} onChange={(event) => changeLanguage(event.target.value === 'hi' ? 'hi' : 'en')}>
                        <option value="en">{t('English')}</option>
                        <option value="hi">{t('Hindi')}</option>
                      </select>
                    </label>
                    <p className="team-form-note">{t('Your language preference is saved on this device.')}</p>
                  </section>
                  <PartnerTermsPolicy translate={t} />
                </div>
              )}

              <section className="team-dashboard-card" hidden={accountTab !== 'submit'}>
                {member.status !== 'approved' && !editingLeadId && (
                  <div className="team-profile-required-alert" role="note">
                    <div><strong>{t('Your partner account is awaiting admin approval.')}</strong><p>{t('You can explore the portal, but lead submission is disabled until your account is approved.')}</p></div>
                  </div>
                )}
                {!member.profileComplete && !editingLeadId && (
                  <div className="team-profile-required-alert" role="note">
                    <div><strong>{t('Complete your partner profile')}</strong><p>{t('Name, mobile, state and district, Aadhaar number, profile photo, and Aadhaar document are required before lead submission.')}</p></div>
                    <button type="button" onClick={() => navigateToTab('account')}>{t('Complete profile')}</button>
                  </div>
                )}
                <div className="team-dashboard-card-header"><div><h3>{t(editingLeadId ? 'Edit customer details' : 'Customer details')}</h3><p>{t(editingLeadId ? 'Update your referral and its loan application details.' : 'Enter the customer’s loan requirement and supporting details.')}</p></div></div>
            <form className="team-lead-form" onSubmit={(event) => void submitLead(event)}>
              <label className="team-field"><span className="team-field-label">{t('Customer name')} <span className="team-required" aria-hidden="true">*</span></span>
                <input required minLength={2} maxLength={120} value={lead.name} onChange={(event) => setLead({ ...lead, name: event.target.value })} placeholder={t('Full name')} autoComplete="name" />
              </label>
              <label className="team-field"><span className="team-field-label">{t('Mobile number')} <span className="team-required" aria-hidden="true">*</span></span>
                <div className="team-phone-input"><span>+91</span><input required inputMode="numeric" pattern="[6-9][0-9]{9}" maxLength={10} value={lead.phone} onChange={(event) => setLead({ ...lead, phone: event.target.value.replace(/\D/g, '').slice(0, 10) })} placeholder={t('10-digit number')} autoComplete="tel-national" /></div>
              </label>
              <label className="team-field"><span className="team-field-label">{t('Email')} <span className="team-optional">({t('Optional')})</span></span>
                <input type="email" maxLength={254} value={lead.email} onChange={(event) => setLead({ ...lead, email: event.target.value })} placeholder="customer@email.com" autoComplete="email" />
              </label>
              <label className="team-field"><span className="team-field-label">{t('Loan requirement')} <span className="team-required" aria-hidden="true">*</span></span>
                <select required value={lead.loanType} onChange={(event) => setLead({ ...lead, loanType: event.target.value as LoanType, loanDetails: {} })}>
                  {loanTypes.map((loanType) => <option key={loanType} value={loanType}>{t(loanType)}</option>)}
                </select>
              </label>
              <label className="team-field"><span className="team-field-label">{t('Loan amount')} <span className="team-optional">({t('Optional')})</span></span>
                <div className="team-money-input"><span>₹</span><input type="number" min="0" max="1000000000" value={lead.loanAmount} onChange={(event) => setLead({ ...lead, loanAmount: event.target.value })} placeholder={t(lead.loanType === 'Home Loan' ? 'Based on property value and eligibility' : lead.loanType === 'Business Loan' ? 'Based on turnover, profit and lender' : 'Based on income and lender')} /></div>
              </label>
              <label className="team-field"><span className="team-field-label">{t('City')} <span className="team-optional">({t('Optional')})</span></span>
                <input maxLength={80} value={lead.city} onChange={(event) => setLead({ ...lead, city: event.target.value })} placeholder="Customer's city" />
              </label>
              <p className="team-form-note team-field-wide">{t(loanForms[lead.loanType].summary)}</p>
              <details className="team-loan-section" open>
                <summary>{t('Loan details checklist')}</summary>
                <div className="team-checklist-groups">
                  <section className="team-checklist-group">
                    <h4>{t('Loan overview')}</h4>
                  {loanForms[lead.loanType].overview.map((field) => (
                    <div className="team-requirement-card" key={`overview.${field.id}`}>
                      <label className="team-requirement-toggle">
                        <input
                          type="checkbox"
                          checked={lead.loanDetails[`required.overview.${field.id}`] === 'yes' || lead.loanDetails[`overview.${field.id}`] !== undefined}
                          onChange={(event) => setRequirement('overview', field, event.target.checked)}
                        />
                        <span><strong>{t(field.label)}{(lead.loanDetails[`required.overview.${field.id}`] === 'yes' || lead.loanDetails[`overview.${field.id}`] !== undefined) && <span className="team-required" aria-hidden="true"> *</span>}</strong>{field.placeholder && <small>{t(field.placeholder)}</small>}</span>
                      </label>
                      {(lead.loanDetails[`required.overview.${field.id}`] === 'yes' || lead.loanDetails[`overview.${field.id}`] !== undefined) && (
                        <div className="team-requirement-input">
                          {field.options ? (
                            <select required aria-label={t(field.label)} value={lead.loanDetails[`overview.${field.id}`] ?? ''} onChange={(event) => setLoanDetail(`overview.${field.id}`, event.target.value)}>
                            <option value="">{t('Select an option')}</option>
                            {field.options.map((option) => <option key={option} value={option}>{t(option)}</option>)}
                            </select>
                          ) : (
                            <input required aria-label={t(field.label)} value={lead.loanDetails[`overview.${field.id}`] ?? ''} onChange={(event) => setLoanDetail(`overview.${field.id}`, event.target.value)} placeholder={t('Enter value')} />
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                  </section>
                  <section className="team-checklist-group">
                    <div className="team-eligibility-note" role="note">
                      <strong>{t('Eligibility requirements')}</strong>
                      <ul className="team-eligibility-points">
                        {loanForms[lead.loanType].eligibility.map((field) => (
                          <li key={`eligibility.${field.id}`}>
                            <strong>{t(field.label)}:</strong>
                            <span>{t(field.placeholder ?? field.options?.join(' / ') ?? '')}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </section>
                </div>
              </details>
              <details className="team-loan-section">
                <summary>{t('Required documents')}</summary>
                <div className="team-document-groups">
                  {activeDocumentGroups(lead.loanType, lead.loanDetails).map((group) => (
                    <section className="team-document-list-group" key={group.key}>
                      <h4>{t(group.title)}</h4>
                      <ul>{group.items.map((item) => (
                        <li key={item.id}>
                          <span>{t(item.label)}</span>
                          <small>{t(item.requirement)}</small>
                        </li>
                      ))}</ul>
                    </section>
                  ))}
                  {lead.loanType !== 'Business Loan' && !lead.loanDetails['overview.applicantType'] && (
                    <p className="team-form-note">{t('Select an applicant type in the loan details checklist to see the matching document list.')}</p>
                  )}
                  {lead.loanType === 'Business Loan' && !lead.loanDetails['overview.businessType'] && (
                    <p className="team-form-note">{t('Select a business constitution in the loan details checklist to see its required documents.')}</p>
                  )}
                  <section className="team-document-manual">
                    <h4>{t('Add a document')}</h4>
                    <p>{t('Add a PDF or image, or take a photo. Maximum 8 files, 10 MB each.')}</p>
                    <p>{t('Name the PAN file “PAN card”. For Aadhaar, name the two photos “Aadhaar card front” and “Aadhaar card back”.')}</p>
                    <div className="team-identity-number-fields">
                      <label>
                        <span className="team-field-label">{t('PAN number')} <span className="team-required" aria-hidden="true">*</span></span>
                        <input
                          type="text"
                          inputMode="text"
                          autoComplete="off"
                          maxLength={10}
                          value={panNumber}
                          aria-required="true"
                          aria-describedby="team-identity-number-note"
                          onChange={(event) => setPanNumber(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10))}
                          placeholder="ABCDE1234F"
                        />
                        {panNumber.length === 10 && (
                          <small className={panNumberFormat.test(panNumber) ? 'team-number-valid' : 'team-number-invalid'} aria-live="polite">
                            {panNumberFormat.test(panNumber) ? t('PAN format looks valid') : t('Enter a PAN number in a valid format, e.g. ABCDE1234F.')}
                          </small>
                        )}
                      </label>
                      <label>
                        <span className="team-field-label">{t('Aadhaar number')} <span className="team-required" aria-hidden="true">*</span></span>
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="off"
                          maxLength={14}
                          value={formatAadhaarNumber(aadhaarNumber)}
                          aria-required="true"
                          aria-describedby="team-identity-number-note"
                          onChange={(event) => setAadhaarNumber(event.target.value.replace(/\D/g, '').slice(0, 12))}
                          placeholder="0000 0000 0000"
                        />
                        {aadhaarNumber.length === 12 && (
                          <small className={aadhaarNumberFormat.test(aadhaarNumber) ? 'team-number-valid' : 'team-number-invalid'} aria-live="polite">
                            {aadhaarNumberFormat.test(aadhaarNumber) ? t('Aadhaar format looks valid') : t('Enter a valid 12-digit Aadhaar number.')}
                          </small>
                        )}
                      </label>
                      <p id="team-identity-number-note">{t('Numbers are checked locally for format only; they are not verified against official records, saved, or submitted.')}</p>
                    </div>
                    <label className="team-document-name-field">
                      <span className="team-field-label">{t('Document name')} <span className="team-required" aria-hidden="true">*</span></span>
                      <input maxLength={160} value={manualDocumentName} onChange={(event) => setManualDocumentName(event.target.value)} placeholder={t('Document name')} />
                    </label>
                    <p className="team-aadhaar-reminder" role="note">{t('For Aadhaar, include both the front and back. Add two photos/images or one PDF containing both sides.')}</p>
                    <div className="team-document-manual-actions">
                      <label className="team-file-picker">
                        <span>{t('Choose image or PDF')}</span>
                        <input type="file" accept="image/*,application/pdf,.pdf" onChange={(event) => {
                          const file = event.target.files?.[0] ?? null
                          if (file && file.size > maxFileSize) {
                            setError('Each document must be smaller than 10 MB.')
                            event.target.value = ''
                            return
                          }
                          event.target.value = ''
                          setError('')
                          setPendingDocumentFile(file)
                        }} />
                      </label>
                      <label className="team-file-picker team-camera-picker">
                        <span>{t('Take photo')}</span>
                        <input type="file" accept="image/*" capture="environment" onChange={(event) => {
                          const file = event.target.files?.[0] ?? null
                          if (file && file.size > maxFileSize) {
                            setError('Each document must be smaller than 10 MB.')
                            event.target.value = ''
                            return
                          }
                          event.target.value = ''
                          setError('')
                          setPendingDocumentFile(file)
                        }} />
                      </label>
                      {pendingDocumentFile && <span className="team-document-pending-file">{pendingDocumentFile.name}</span>}
                      <button className="team-document-add" type="button" onClick={addManualDocument} disabled={busy}>{t('Add document')}</button>
                    </div>
                    {manualDocuments.length > 0 && (
                      <div className="team-document-upload-list">
                        <h5>{t('Documents to upload')}</h5>
                        <ul>{manualDocuments.map((document) => (
                          <li key={document.key}>
                            <span><strong>{document.name}</strong><small>{files[document.key]?.name}</small></span>
                            <button type="button" onClick={() => removeManualDocument(document.key)} disabled={busy}>{t('Remove')}</button>
                          </li>
                        ))}</ul>
                      </div>
                    )}
                    {existingDocuments.length > 0 && (
                      <div className="team-document-upload-list">
                        <h5>{t('Previously added documents')}</h5>
                        <ul>{existingDocuments.map((document) => (
                          <li key={document.id}><span><strong>{document.name}</strong><small>{document.filename ?? document.name}</small></span></li>
                        ))}</ul>
                      </div>
                    )}
                  </section>
                </div>
              </details>
              <label className="team-field team-field-wide"><span className="team-field-label">{t('Note for our team')} <span className="team-optional">({t('Optional')})</span></span>
                <textarea rows={3} maxLength={2000} value={lead.notes} onChange={(event) => setLead({ ...lead, notes: event.target.value })} placeholder="Anything helpful about this customer's requirement…" />
              </label>
              {message && <p className="team-alert team-alert-success team-field-wide" role="status">{message}</p>}
              <p className="team-form-note team-field-wide">{t('Customer details are shared securely with the Dhanvia team.')}</p>
              <div className="team-form-actions team-field-wide">
                <button className="team-submit" type="submit" disabled={busy || (!editingLeadId && (member.status !== 'approved' || !member.profileComplete))}>{busy ? t('Saving…') : editingLeadId ? t('Save changes') : t('Submit lead')}</button>
                {editingLeadId && <button className="team-end-task" type="button" onClick={endTask} disabled={busy}>{t('Cancel edit')}</button>}
              </div>
            </form>
              </section>

              <section className="team-dashboard-card" hidden={accountTab !== 'leads'}>
                <div className="team-dashboard-card-header"><div><h3>{t('Your referrals')}</h3><p>{t('Follow the latest stage and status for each lead you submitted.')}</p></div><span className="team-lead-total">{leads.length} {t('total')}</span></div>
                {loadingLeads ? <div className="team-list-loading">{t('Loading your leads…')}</div> : leads.length === 0 ? (
                  <p className="team-empty">{t('No referrals yet. Share a new lead to see it here.')}</p>
                ) : <TeamLeadTable language={language} leads={leads} onViewDetails={openLeadDetails} onEdit={editLead} onWithdraw={withdrawLead} withdrawingLeadId={withdrawingLeadId} />}
              </section>

              <section className="team-dashboard-card team-lead-details-card" hidden={accountTab !== 'leadDetails'}>
                {loadingLeads && !selectedLead ? <div className="team-list-loading">{t('Loading referral details…')}</div> : selectedLead ? (
                  <TeamLeadDetails language={language} lead={selectedLead} onBack={() => navigateToTab('leads')} onEdit={editLead} />
                ) : (
                  <div className="team-lead-not-found">
                    <h3>{t('Referral not found')}</h3>
                    <p>{t('This referral is unavailable or no longer belongs to your active partner list.')}</p>
                    <button type="button" className="team-lead-detail-back" onClick={() => navigateToTab('leads')}>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M19 12H5m7 7-7-7 7-7" />
                      </svg>
                      {t('Back to my leads')}
                    </button>
                  </div>
                )}
              </section>
            </div>
          </div>
        ) : (
          <div className="team-account-layout">
            <aside className="team-account-sidebar" aria-label={t('Partner account')}>
              <div className="team-account-brand">
                <strong>Dhanvia.</strong>
                <span>PARTNER WORKSPACE</span>
              </div>
              <button type="button" className="team-account-logout" onClick={() => void signOut()} disabled={busy}>Sign out</button>
            </aside>
            <div className="team-account-main">
              <div className="team-account-heading">
                <div><span className="team-eyebrow">PARTNER WORKSPACE</span><h2 id="team-page-title">Account status</h2><p>Your partner account review and approval status.</p></div>
                <span className="team-profile-status is-rejected"><i /> {t('Not approved')}</span>
              </div>
              <section className="team-dashboard-card team-approval-card">
                <span className="team-eyebrow">APPLICATION STATUS</span>
                <h3>{t('We could not approve this account')}</h3>
                <p>{t('This account was not approved by the Dhanvia admin team. Please contact us if you need help.')}</p>
              </section>
              <section className="team-dashboard-card team-training-section">
                <div className="team-dashboard-card-header">
                  <div><h3>{t('Training resources')}</h3><p>{t('Watch the video and review the materials shared by your admin.')}</p></div>
                </div>
                <TeamTrainingLibrary items={trainingItems} loading={loadingTraining} error={trainingError} translate={t} />
              </section>
              {notifications.filter((notification) => notification.kind === 'profile_reminder').slice(0, 1).map((notification) => (
                <section className="team-dashboard-card team-notification-history" key={notification.id}>
                  <div className="team-dashboard-card-header">
                    <div><h3>{notification.title}</h3><p>{t('Profile reminder')}</p></div>
                  </div>
                  <p>{notification.message}</p>
                  {!notification.readAt && <button className="team-notification-more" type="button" onClick={() => void markNotificationRead(notification)}>{t('Mark read')}</button>}
                </section>
              ))}
            </div>
          </div>
        )) : (
          <div className="team-auth-layout">
            <div className={`team-auth-card${authMode === 'login' ? ' is-login' : ''}`}>
              <section className="team-auth-welcome" aria-labelledby="team-page-title">
                <span className="team-auth-avatar" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none">
                    <circle cx="12" cy="8" r="3.5" stroke="currentColor" strokeWidth="2" />
                    <path d="M5 20c.5-3.8 3-5.8 7-5.8s6.5 2 7 5.8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  </svg>
                </span>
                <h2 id="team-page-title">{authMode === 'signup' ? 'Create your account' : 'Welcome back'}</h2>
                <p>{authMode === 'signup'
                  ? 'Get started to access Dhanvia’s business services.'
                  : 'Sign in to your Dhanvia partner account.'}</p>
              </section>
              <form className="team-login-form" onSubmit={(event) => void signInPartnerWithGoogle(event)}>
                {authMode === 'signup' && (
                  <>
                    <label className="team-auth-input-shell">
                      <span className="sr-only">Full name</span>
                      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="8" r="4" stroke="currentColor" strokeWidth="1.8" /><path d="M4.5 20c.5-4 3.2-6 7.5-6s7 2 7.5 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
                      <input required minLength={2} maxLength={120} autoComplete="name" value={identity.name} onChange={(event) => setIdentity({ ...identity, name: event.target.value })} placeholder="Full name" />
                    </label>
                    <label className="team-auth-input-shell team-auth-phone-shell">
                      <span className="sr-only">Mobile number</span>
                      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6.7 3.8 9.3 7l-1.6 2.2a15.4 15.4 0 0 0 7.1 7.1l2.2-1.6 3.2 2.6-.8 3.1a2 2 0 0 1-2.2 1.5C9.3 20.7 3.3 14.7 2.1 6.8a2 2 0 0 1 1.5-2.2l3.1-.8Z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
                      <span className="team-auth-country-code">+91</span>
                      <input required type="tel" inputMode="numeric" pattern="[6-9][0-9]{9}" maxLength={10} autoComplete="tel-national" value={identity.phone} onChange={(event) => setIdentity({ ...identity, phone: event.target.value.replace(/\D/g, '').slice(0, 10) })} placeholder="Mobile number" />
                    </label>
                  </>
                )}
                {message && <p className="team-alert team-alert-success" role="status">{message}</p>}
                <button className="team-submit team-google-signin" type="submit" disabled={busy}>
                  <span className="team-auth-google-mark" aria-hidden="true">G</span>
                  {busy ? 'Signing in…' : authMode === 'signup' ? 'Continue with Google' : 'Sign in with Google'}
                </button>
              </form>
              <div className="team-auth-divider"><span>or</span></div>
              <p className="team-auth-existing-account">
                {authMode === 'signup' ? 'Already have an account?' : 'New to Dhanvia?'}
                <button type="button" onClick={() => { setAuthMode(authMode === 'signup' ? 'login' : 'signup'); setError(''); setMessage('') }} disabled={busy}>
                  {authMode === 'signup' ? 'Login' : 'Create account'}
                </button>
              </p>
            </div>
          </div>
        )}
      </div>
      {member && accountTab !== 'calculator' && (
        <>
          {!isCalculatorOpen && (
            <button className="team-calculator-launcher" type="button" onClick={() => setIsCalculatorOpen(true)}>
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2.5" stroke="currentColor" strokeWidth="1.8" /><path d="M8 7h8v3H8zM8 14h2M14 14h2M8 18h2M14 18h2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
              <span>{t('Open loan calculator')}</span>
            </button>
          )}
          {isCalculatorOpen && (
            <section id="team-floating-calculator" className="team-loan-calculator team-loan-calculator-floating" role="dialog" aria-modal="false" aria-labelledby="team-floating-calculator-title">
              <header className="team-calculator-floating-header">
                <div>
                  <strong id="team-floating-calculator-title">{t('Loan calculator')}</strong>
                  <span>
                    <span className="team-desktop-copy">{t('Estimate your monthly EMI and total interest for home, personal, and business loans.')}</span>
                    <span className="team-mobile-copy">{t('Quick EMI estimate')}</span>
                  </span>
                </div>
                <button className="team-calculator-close" type="button" aria-label={t('Close loan calculator')} onClick={() => setIsCalculatorOpen(false)}>×</button>
              </header>
              <LoanCalculatorContent
                loanType={calculatorLoanType}
                amount={calculatorAmount}
                annualRate={calculatorRate}
                months={calculatorMonths}
                results={calculatorResults}
                language={language}
                onLoanTypeChange={changeCalculatorLoanType}
                onAmountChange={setCalculatorAmount}
                onRateChange={setCalculatorRate}
                onMonthsChange={setCalculatorMonths}
              />
            </section>
          )}
        </>
      )}
    </section>
  )
}

function TeamTrainingLibrary({
  items,
  loading,
  error,
  translate: t,
}: {
  items: TeamTrainingItem[]
  loading: boolean
  error: string
  translate: (text: string) => string
}) {
  if (loading) return <p className="team-training-state" role="status">{t('Loading…')}</p>
  if (error) return <p className="team-training-state team-training-error" role="alert">{error}</p>
  if (items.length === 0) return <p className="team-training-state">{t('No training materials have been published yet.')}</p>

  return (
    <div className="team-training-list">
      {items.map((item) => (
        <article className="team-training-item" key={item.id}>
          <div className="team-training-item-heading">
            <div>
              <span className="team-training-kind">{t(item.kind === 'video' ? 'Video' : item.kind === 'pdf' ? 'PDF' : 'Guide')}</span>
              <h4>{item.title}</h4>
              {item.description && <p>{item.description}</p>}
            </div>
          </div>
          {item.kind === 'video' && item.videoId && (
            <div className="team-training-video-wrap">
              <iframe
                className="team-training-video"
                src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(item.videoId)}`}
                title={item.title}
                loading="lazy"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
              />
            </div>
          )}
          {item.kind === 'pdf' && item.file && (
            <a className="team-training-file-link" href={teamApi.trainingFileUrl(item.id)} target="_blank" rel="noopener noreferrer">
              {t('Open PDF material')} <span aria-hidden="true">↗</span>
            </a>
          )}
          {item.kind === 'guide' && (
            <div className="team-training-guide">
              {item.body && <p>{item.body}</p>}
              {item.steps.length > 0 && <ol>{item.steps.map((step, index) => <li key={`${item.id}-${index}`}>{step}</li>)}</ol>}
              <a className="team-training-file-link" href={teamApi.trainingGuidePdfUrl(item.id)}>
                {t('Download PDF guide')} <span aria-hidden="true">↓</span>
              </a>
            </div>
          )}
        </article>
      ))}
    </div>
  )
}

interface PartnerTermsSection {
  title: string
  paragraphs: string[]
  points?: string[]
}

const partnerTermsSections: PartnerTermsSection[] = [
  {
    title: '1. Scope and application',
    paragraphs: [
      'These Partner Program Terms & Conditions explain how Dhanvia partner referrals are submitted, reviewed, tracked, and considered for commission. They apply to use of the partner portal and should be read with any separate written partner agreement. Applicable law and any signed agreement take precedence where they conflict with this portal policy.',
      'The policy describes the current portal process; it is not a promise that a lender will accept, approve, price, or disburse any loan.',
    ],
  },
  {
    title: '2. Partner account and lead-submission access',
    paragraphs: [
      'Partner accounts are subject to Dhanvia review. An account marked pending or rejected cannot submit new referrals. Before submitting a first new lead, an approved partner must complete their name, mobile number, state and district, verified Gmail account, Aadhaar number, profile photo, and an Aadhaar PDF containing both sides.',
      'Bank or payout details are optional when submitting leads. They can be added securely in Earnings, but must be on file before an approved commission can be prepared for payout.',
    ],
    points: [
      'Keep your name, email, phone number, and account details accurate and current.',
      'Do not share your sign-in code or account access with another person. Sign out on shared devices and report suspected unauthorized access through an official Dhanvia channel.',
    ],
  },
  {
    title: '3. Customer permission and referral accuracy',
    paragraphs: [
      'Before entering a customer referral, obtain the customer’s informed permission to share their contact, financial, loan, and supporting-document information with Dhanvia and the relevant service or lending parties for referral handling and loan assessment.',
      'Submit information that is complete and accurate to the best of your knowledge. Correct errors promptly through the portal when editing is available. Check My Leads before creating another referral for the same customer and requirement.',
    ],
    points: [
      'Never forge, alter, conceal, or knowingly submit misleading information or documents.',
      'Do not submit passwords, one-time codes, PINs, card security codes, or online-banking credentials. Do not put sensitive identity or account numbers in free-text notes unless the form specifically requests them.',
      'Do not reuse, sell, publish, or disclose customer information for unrelated purposes.',
    ],
  },
  {
    title: '4. Loan-specific information and documents',
    paragraphs: [
      'Choose the correct loan type and complete the questions shown in that lead form. The portal checklist and any current lender instructions determine which supporting documents are requested; requirements can vary by lender, applicant, location, and product.',
    ],
    points: [
      'Home loan: provide the requested amount and tenure, property location and status, applicant income and employment or business details, and existing monthly obligations. Property documents may be requested during assessment.',
      'Personal loan: provide the requested amount and purpose, income, employment or business details, work experience where requested, and existing monthly obligations.',
      'Business loan: provide the requested amount and purpose, business type and sector, time in operation, turnover or revenue, profitability, and existing obligations where requested.',
      'Upload clear documents only with the customer’s permission. Dhanvia or a lender may request clarification or additional documents; an uploaded checklist does not guarantee that an application is complete or eligible.',
    ],
  },
  {
    title: '5. Referral review and status tracking',
    paragraphs: [
      'After submission, the referral enters verification and eligibility review. Its status may progress through verification, loan processing, disbursement, and commission updates. Use My Leads and Notifications for the latest recorded information and respond to clarification requests promptly.',
      'Submitting a lead is not the same as lender acceptance, loan sanction, or disbursement. Review times vary, and no processing or disbursement timeline is guaranteed. A referral may be returned for clarification or may not proceed.',
      'Withdrawal is available only while a referral is still untouched and the portal permits it. Once verification or processing has started, contact Dhanvia support rather than submitting a duplicate referral.',
    ],
  },
  {
    title: '6. Loan rates, offers, and estimates',
    paragraphs: [
      'Any rate shown in Offers, including the displayed business-loan starting rate of 10.75%, is indicative and subject to the applicable offer terms, availability, applicant eligibility, credit assessment, loan amount, tenure, and the lender’s final decision. The lender’s written offer and loan documents determine the actual rate, fees, charges, and repayment terms.',
      'The loan calculator and eligibility checker are planning tools based on the information and assumptions entered. Their results are estimates only; they are not a lender decision, pre-approval, sanction, or guarantee of a particular rate or amount.',
      'Do not promise a customer approval, disbursement date, interest rate, fee, or other lender term. Refer the customer to the official written terms for confirmation. Do not collect a fee in Dhanvia’s name unless you have specific written authorization.',
    ],
  },
  {
    title: '7. Commission eligibility and calculation',
    paragraphs: [
      'The current partner commission rate is 3% of the loan amount that Dhanvia verifies as actually disbursed for an eligible partner referral. A lead must be marked completed, and an authorized Dhanvia admin must record and verify the disbursed amount before a commission record is created.',
      'A submitted lead, eligibility estimate, lender approval, or sanctioned amount alone does not earn commission. No commission is calculated on amounts that have not been disbursed and verified. Commission is calculated from the verified disbursed amount recorded for that referral and rounded to the nearest paise.',
      'Example: if the verified disbursed amount is ₹10,00,000, 3% is ₹30,000, subject to admin review and approval.',
    ],
  },
  {
    title: '8. Commission review, payout, and tax',
    paragraphs: [
      'A calculated commission first appears as pending admin approval. Dhanvia may approve it or reject it with a recorded reason. After approval, its status will show whether payout details are still needed, it is ready for payout, or payment has been recorded. A commission is not paid merely because it appears as earned or approved.',
      'Payout details are securely stored and are not required to submit a lead. If details are missing after approval, add accurate bank details in Earnings so the commission can be prepared for payout. Payout timing depends on review and payment processing; the portal does not promise a fixed payment date. Check Earnings for the recorded status and reference.',
      'You are responsible for your applicable tax reporting and obligations. Any required tax documentation or statutory treatment is subject to applicable law; consult a qualified tax professional about your circumstances.',
    ],
  },
  {
    title: '9. Privacy and account security',
    paragraphs: [
      'Use customer information only to handle the referral and related loan process, and only as permitted by the customer and applicable law. Keep documents and account details confidential, use the authorized portal for uploads, and do not retain extra copies longer than needed for the referral.',
      'Partner Aadhaar numbers are encrypted when stored and are not displayed in the portal. Do not send Aadhaar numbers or documents in ordinary support messages.',
      'Notify Dhanvia through an official channel if you suspect customer data or your partner account has been exposed. Do not send Aadhaar, bank, or other sensitive documents through an unapproved channel.',
    ],
  },
  {
    title: '10. Fair conduct and prohibited activity',
    paragraphs: [
      'Partners must communicate honestly, treat customers fairly, follow applicable laws and lender instructions, and make clear that final lending decisions belong to the lender. Do not impersonate Dhanvia or a lender, use unauthorized branding, pressure a customer, fabricate documents, or misrepresent the status or terms of a loan.',
      'Dhanvia may review referrals and program activity, request supporting information, and take action permitted by the partner agreement and applicable law where information is misleading, consent is missing, or the portal is misused.',
    ],
  },
  {
    title: '11. Questions and policy updates',
    paragraphs: [
      'For a referral or commission question, contact Dhanvia through an official support channel and include the referral ID. Do not include sensitive identity or banking details in an ordinary support message.',
      'Dhanvia may update this policy. The latest version and review date will be shown in Settings. If you have a separate signed partner agreement, review it alongside this policy.',
    ],
  },
]

function PartnerTermsPolicy({ translate: t }: { translate: (text: string) => string }) {
  return (
    <section className="team-dashboard-card team-policy-card">
      <div className="team-dashboard-card-header">
        <div>
          <h3>{t('Partner Program Terms & Conditions')}</h3>
          <p>{t('Read these terms before submitting or managing customer referrals.')}</p>
        </div>
      </div>
      <p className="team-policy-meta">{t('Operational policy · Last reviewed 10 December 2026 · Policy text: English')}</p>
      <ol className="team-policy-sections">
        {partnerTermsSections.map((section) => (
          <li className="team-policy-section" key={section.title}>
            <h4>{t(section.title)}</h4>
            {section.paragraphs.map((paragraph) => <p key={paragraph}>{t(paragraph)}</p>)}
            {section.points && (
              <ul>
                {section.points.map((point) => <li key={point}>{t(point)}</li>)}
              </ul>
            )}
          </li>
        ))}
      </ol>
      <section className="team-policy-contact" aria-labelledby="team-policy-contact-title">
        <h4 id="team-policy-contact-title">{t('Contact Dhanvia')}</h4>
        <p>{t('For questions about referrals or commissions, contact our partner support team.')}</p>
        <a href={`https://wa.me/${contactPhone.whatsapp}`} target="_blank" rel="noopener noreferrer">
          <strong>{t('WhatsApp')}</strong>
          <span>{contactPhone.display}</span>
        </a>
        <p className="team-policy-contact-note">
          {t('The support Gmail address has not been confirmed yet. Please use WhatsApp for now.')}
        </p>
      </section>
      <p className="team-policy-footer">{t('This portal policy is general operational information and does not replace a separate signed partner agreement or applicable law.')}</p>
    </section>
  )
}

function PartnerOffers({
  translate: t,
  onCalculateBusinessLoan,
  onOpenEligibility,
  onViewEarnings,
}: {
  translate: (text: string) => string
  onCalculateBusinessLoan: () => void
  onOpenEligibility: () => void
  onViewEarnings: () => void
}) {
  const [showRates, setShowRates] = useState(false)

  return (
    <section className="team-offers">
      <article className="team-offer-banner">
        <div className="team-offer-icon" aria-hidden="true">
          <svg viewBox="0 0 96 96" fill="none">
            <path d="M37 9h22l7 11H30l7-11Z" fill="currentColor" />
            <path d="M27 27c-3 5-9 10-13 18-7 14-8 29 1 38 8 8 21 10 33 10s25-2 33-10c9-9 8-24 1-38-4-8-10-13-13-18H27Z" fill="currentColor" />
            <path d="M37 56c0-5 4-9 10-9s10 4 10 9-4 9-10 9-10-4-10-9Zm-2 17 26-34" stroke="#b8f1dc" strokeWidth="7" strokeLinecap="round" />
            <circle cx="37" cy="27" r="3" fill="#b8f1dc" />
            <circle cx="59" cy="27" r="3" fill="#b8f1dc" />
          </svg>
        </div>
        <div className="team-offer-copy">
          <h3>{t('Interest Rate for Business Loan')}</h3>
          <button type="button" className="team-offer-view-button" aria-expanded={showRates} onClick={() => setShowRates((value) => !value)}>
            {t(showRates ? 'Hide Rates' : 'View Rates')}
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d={showRates ? 'm5 12 5-5 5 5' : 'm7 4 6 6-6 6'} stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
        <div className="team-offer-rate">
          <strong>{t('Starting from 10.75%*')}</strong>
          <span>{t('Terms & Conditions Apply*')}</span>
        </div>
      </article>
      {showRates && (
        <section className="team-offer-details" aria-label={t('Business loan rate information')}>
          <div>
            <h4>{t('Business loan rate information')}</h4>
            <p>{t('The displayed rate is a starting rate only. Final rates depend on lender assessment, applicant eligibility, credit profile, loan amount, and loan terms.')}</p>
          </div>
          <button type="button" className="team-offer-calculate" onClick={onCalculateBusinessLoan}>
            {t('Calculate a business loan EMI')}
          </button>
        </section>
      )}
      <div className="team-offer-grid">
        <article className="team-offer-card">
          <div className="team-offer-card-icon team-offer-commission-icon" aria-hidden="true">
            <svg viewBox="0 0 32 32" fill="none">
              <circle cx="16" cy="16" r="13" stroke="currentColor" strokeWidth="2" />
              <path d="M11 21 21 11M11.5 11.5h.02M20.5 20.5h.02" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
            </svg>
          </div>
          <div className="team-offer-card-copy">
            <h3>{t('3% Commission on Verified Disbursements')}</h3>
            <p>{t('Eligible partners earn 3% of each loan’s verified disbursed amount after disbursement and verification. Commission approval and payout are tracked in Earnings.')}</p>
            <button type="button" onClick={onViewEarnings}>{t('View earnings')} <span aria-hidden="true">›</span></button>
          </div>
        </article>
        <article className="team-offer-card">
          <div className="team-offer-card-icon team-offer-tools-icon" aria-hidden="true">
            <svg viewBox="0 0 32 32" fill="none">
              <rect x="5" y="3.5" width="22" height="25" rx="4" stroke="currentColor" strokeWidth="2" />
              <path d="M10 8h12v5H10zM10 18h3M19 18h3M10 23h3M19 23h3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <div className="team-offer-card-copy">
            <h3>{t('Free Loan Calculator & Eligibility Checker')}</h3>
            <p>{t('Estimate EMI, total interest, and initial eligibility for home, personal, and business loans using the tools in your dashboard.')}</p>
            <div className="team-offer-tool-actions">
              <button type="button" onClick={onCalculateBusinessLoan}>{t('Open Loan Calculator')}</button>
              <button type="button" onClick={onOpenEligibility}>{t('Open Eligibility Checker')}</button>
            </div>
          </div>
        </article>
      </div>
    </section>
  )
}

function createLeadForm(
  input: TeamLeadInput,
  loanType: LoanType,
  files: Record<string, File>,
  manualDocuments: ManualDocument[],
): FormData {
  const form = new FormData()
  Object.entries(input).forEach(([key, value]) => {
    form.append(key, key === 'loanDetails' ? JSON.stringify(value) : String(value))
  })
  const keys = Object.keys(files)
  form.append('documentKeys', JSON.stringify(keys))
  form.append('documentLabels', JSON.stringify(keys.map((key) => (
    manualDocuments.find((document) => document.key === key)?.name ?? documentLabel(loanType, key)
  ))))
  keys.forEach((key) => form.append('documents', files[key]))
  return form
}

function TeamLeadTable({
  language,
  leads,
  onViewDetails,
  onEdit,
  onWithdraw,
  withdrawingLeadId,
}: {
  language: TeamLanguage
  leads: TeamLead[]
  onViewDetails: (lead: TeamLead) => void
  onEdit: (lead: TeamLead) => void
  onWithdraw: (lead: TeamLead) => void
  withdrawingLeadId: string | null
}) {
  const t = (text: string) => translate(language, text)
  return (
    <div className="team-table-wrap">
      <table className="team-lead-table">
        <thead>
          <tr>
            <th className="team-col-id">ID</th>
            <th className="team-col-customer">{t('Customer name')}</th>
            <th className="team-col-loan">{t('Loan type')}</th>
            <th className="team-col-status">{t('Status')}</th>
            <th className="team-col-progress">{t('Lead progress')}</th>
            <th className="team-col-submitted">{t('Submitted')}</th>
            <th className="team-col-files">{t('Files')}</th>
            <th className="team-col-actions">{t('Actions')}</th>
          </tr>
        </thead>
        <tbody>
          {leads.map((lead) => (
            <tr key={lead._id}>
              <td className="team-col-id"><span className="team-lead-id">{lead.leadId}</span></td>
              <td className="team-col-customer">
                <div className="team-lead-customer">
                  <strong>{lead.name}</strong>
                </div>
              </td>
              <td className="team-col-loan"><span className="team-loan-type">{t(lead.service)}</span></td>
              <td className="team-col-status"><span className={`team-stage-pill team-stage-${lead.status}`}>{stageLabel(lead.status, language)}</span></td>
              <td className="team-col-progress"><TeamLeadProgress language={language} lead={lead} /></td>
              <td className="team-col-submitted"><span className="team-lead-submitted">{formatDate(lead.createdAt)}</span></td>
              <td className="team-col-files"><span className={`team-lead-file-count${lead.documentCount ? ' has-files' : ''}`}>{lead.documentCount || '—'}</span></td>
              <td className="team-col-actions">
                <div className="team-lead-actions">
                  <button
                    type="button"
                    className="team-lead-action is-view"
                    aria-label={`${t('View full details')} for ${lead.name}`}
                    title={t('View full details')}
                    onClick={() => onViewDetails(lead)}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="team-lead-action is-edit"
                    aria-label={`${t('Edit')} ${lead.name}`}
                    title={t('Edit lead details')}
                    onClick={() => onEdit(lead)}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="team-lead-action is-delete"
                    aria-label={`${t('Withdraw')} ${lead.name}'s ${t('referral')}`}
                    title={canWithdrawTeamLeadInPortal(lead) ? t('Withdraw referral') : t('Available only before admin verification')}
                    disabled={!canWithdrawTeamLeadInPortal(lead) || withdrawingLeadId === lead._id}
                    onClick={() => onWithdraw(lead)}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6" />
                    </svg>
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function TeamLeadDetails({ language, lead, onBack, onEdit }: {
  language: TeamLanguage
  lead: TeamLead
  onBack: () => void
  onEdit: (lead: TeamLead) => void
}) {
  const t = (text: string) => translate(language, text)
  const documents = lead.documents ?? []
  const uploadedDocumentCount = documents.filter((document) => Boolean(document.filename)).length
  const phoneDigits = lead.phone.replace(/\D/g, '')
  const whatsappNumber = phoneDigits.length === 10
    ? `91${phoneDigits}`
    : phoneDigits.length === 11 && phoneDigits.startsWith('0')
      ? `91${phoneDigits.slice(1)}`
      : phoneDigits
  const whatsappUrl = /^\d{10,15}$/.test(whatsappNumber) ? `https://wa.me/${whatsappNumber}` : null
  const loanDetails = loanDetailsForDisplay(lead)
  const updates = [...(lead.tracking?.updates ?? [])].reverse()
  const status = lead.tracking?.status ?? 'verification_pending'

  return (
    <div className="team-lead-details">
      <div className="team-lead-detail-toolbar">
        <button type="button" className="team-lead-detail-back" aria-label={t('Back to my leads')} title={t('Back to my leads')} onClick={onBack}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M19 12H5m7 7-7-7 7-7" />
          </svg>
        </button>
        <button type="button" className="team-lead-detail-edit" aria-label={t('Edit referral')} title={t('Edit referral')} onClick={() => onEdit(lead)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
          </svg>
        </button>
      </div>
      <div className="team-lead-detail-heading">
        <div className="team-lead-detail-identity">
          <h3>{lead.name}</h3>
          <span className="team-lead-detail-id">{lead.leadId}</span>
          <span className="team-lead-detail-loan">{lead.service}</span>
        </div>
        <span className={`team-stage-pill team-stage-${lead.status}`}>{stageLabel(lead.status, language)}</span>
      </div>
      <div className="team-lead-whatsapp-card">
        <div className="team-lead-whatsapp-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none">
            <circle cx="12" cy="12" r="10" fill="#25a85a" />
            <path d="M20.5 11.6a8.4 8.4 0 0 1-12.4 7.4L3.5 20l1.1-4.1a8.4 8.4 0 1 1 15.9-4.3Z" stroke="#fff" strokeWidth="1.7" strokeLinejoin="round" />
            <path d="M8.2 7.7c.3-.4.6-.4.9-.4h.4c.2 0 .4.1.5.4l.8 1.8c.1.2.1.4 0 .6l-.6.7c-.2.2-.2.4 0 .6.4.7 1.1 1.4 1.8 1.8.2.1.4.1.6-.1l.7-.8c.2-.2.4-.2.6-.1l1.8.8c.3.1.4.3.4.5v.4c0 .3-.1.6-.4.9-.5.5-1.2.7-1.9.6-1.1-.2-2.5-.9-3.8-2.2-1.3-1.3-2-2.7-2.2-3.8-.1-.7.1-1.4.6-1.9Z" fill="#fff" />
          </svg>
        </div>
        <div className="team-lead-whatsapp-copy">
          <strong>{t('Contact')} {lead.name} {t('on WhatsApp')}</strong>
          <span>{lead.phone}</span>
        </div>
        {whatsappUrl
          ? <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">{t('Open WhatsApp')}</a>
          : <span className="team-lead-whatsapp-unavailable">{t('WhatsApp link unavailable')}</span>}
      </div>
      <div className="team-lead-detail-grid">
        <section className="team-lead-detail-section team-lead-customer-details">
          <h4>{t('Customer details')}</h4>
          <table className="team-lead-details-table">
            <tbody>
              <tr><th scope="row">{t('Customer name')}</th><td>{lead.name}</td></tr>
              <tr><th scope="row">{t('Mobile number')}</th><td>{lead.phone}</td></tr>
              <tr><th scope="row">{t('Email')}</th><td>{lead.email || t('Not provided')}</td></tr>
              <tr><th scope="row">{t('City')}</th><td>{lead.city || t('Not provided')}</td></tr>
              <tr><th scope="row">{t('Submitted')}</th><td>{formatDate(lead.createdAt)}</td></tr>
            </tbody>
          </table>
          <div className="team-lead-detail-progress" aria-label={t('Referral progress')}>
            <div className="team-lead-detail-section-heading">
              <div><h4>{t('Lead process')}</h4><p>{trackingStatusLabel(status, language)}</p></div>
            </div>
            <TeamLeadProgress language={language} lead={lead} />
          </div>
        </section>
        <section className="team-lead-detail-section team-lead-loan-details">
          <h4>{t('Loan details')}</h4>
          <table className="team-lead-details-table">
            <tbody>
              <tr><th scope="row">{t('Loan type')}</th><td>{t(lead.service)}</td></tr>
              <tr><th scope="row">{t('Requested amount')}</th><td>{lead.loanAmount == null ? t('Not provided') : formatInr(lead.loanAmount, language)}</td></tr>
              {loanDetails.map((detail) => <tr key={detail.label}><th scope="row">{t(detail.label)}</th><td>{t(detail.value)}</td></tr>)}
            </tbody>
          </table>
        </section>
        {lead.notes && (
          <section className="team-lead-detail-section team-lead-detail-wide team-lead-note-card">
            <h4>{t('Note for the Dhanvia team')}</h4>
            <p className="team-lead-detail-note" title={lead.notes}>{lead.notes}</p>
          </section>
        )}
        <section className="team-lead-detail-section">
          <div className="team-lead-detail-section-heading">
            <div>
              <h4>{t('Uploaded documents')}</h4>
              <p>{uploadedDocumentCount} {t(uploadedDocumentCount === 1 ? 'file' : 'files')} {t('attached to this referral')}</p>
            </div>
          </div>
          {documents.length === 0 ? <p className="team-lead-detail-empty">{t('No documents have been uploaded for this referral.')}</p> : (
            <table className="team-lead-documents-table">
              <thead>
                <tr><th>{t('Document')}</th><th>{t('File name')}</th><th>{t('Size')}</th><th>{t('Action')}</th></tr>
              </thead>
              <tbody>
                {documents.map((document) => (
                  <tr key={document.id}>
                    <td>
                      <strong>{document.name}</strong>
                    </td>
                    <td>{document.filename || t('File not available')}</td>
                    <td>{formatFileSize(document.size) || '—'}</td>
                    <td>
                      {document.id && document.filename && (
                        <a href={teamApi.documentFileUrl(lead._id, document.id)} target="_blank" rel="noopener noreferrer">
                          {t('View file')}
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        <section className="team-lead-detail-section">
          <h4>{t('Lead update history')}</h4>
          {updates.length === 0 ? <p className="team-lead-detail-empty">{t('No status updates yet.')}</p> : (
            <ol className="team-lead-history">
              {updates.map((update, index) => (
                <li key={`${update.createdAt}-${index}`}>
                  <span className="team-lead-history-marker" aria-hidden="true" />
                  <div>
                    <strong>{trackingStatusLabel(update.status, language)}</strong>
                    <time dateTime={update.createdAt}>{formatDate(update.createdAt)}</time>
                    {update.remark && <p title={update.remark}>{update.remark}</p>}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  )
}

function canWithdrawTeamLeadInPortal(lead: TeamLead) {
  return lead.stage === 'new'
    && lead.status === 'new'
    && lead.tracking?.status === 'verification_pending'
    && !lead.tracking.withdrawnAt
    && (lead.tracking.updates?.length ?? 0) <= 1
}

function TeamLeadProgress({ lead, language }: { lead: TeamLead; language: TeamLanguage }) {
  const status = lead.tracking?.status ?? 'verification_pending'
  const activeStep = teamLeadTrackingSteps.findIndex((step) => step.status === status)
  const latestUpdate = lead.tracking?.updates[lead.tracking.updates.length - 1]
  const t = (text: string) => translate(language, text)
  return (
    <div className="team-lead-progress" aria-label={`${t('Progress')}: ${trackingStatusLabel(status, language)}`}>
      <ol>
        {teamLeadTrackingSteps.map((step, index) => (
          <li
            key={step.status}
            className={index < activeStep ? 'is-complete' : index === activeStep ? 'is-current' : ''}
            aria-current={index === activeStep ? 'step' : undefined}
            title={t(step.label)}
          >
            <span>{index + 1}</span><small>{t(step.shortLabel)}</small>
          </li>
        ))}
      </ol>
      <p>{latestUpdate?.remark || trackingStatusLabel(status, language)}</p>
    </div>
  )
}
